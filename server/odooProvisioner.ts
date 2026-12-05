import fs from 'fs';
import crypto from 'crypto';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { db } from './db';
import { encryptSecret, decryptSecret } from './secrets';

const execFileAsync = promisify(execFile);

function execDockerWithStdin(args: string[], stdinText: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code: number | null) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr || `docker exited with code ${code}`));
    });
    child.stdin.write(stdinText);
    child.stdin.end();
  });
}
const ODOO_URL = (process.env.ODOO_URL || 'http://127.0.0.1:8069').replace(/\/+$/, '');
const ODOO_BASE_DOMAIN = process.env.ODOO_BASE_DOMAIN || 'erp.karovita.ir';
const ODOO_CONF_PATH = process.env.ODOO_CONF_PATH || '/opt/odoo/config/odoo.conf';
const ODOO_TEMPLATE_DB = process.env.ODOO_TEMPLATE_DB || 'karovita_tpl';
const ODOO_DB_CONTAINER = process.env.ODOO_DB_CONTAINER || 'odoo-db-1';
const ODOO_APP_CONTAINER = process.env.ODOO_APP_CONTAINER || 'odoo-odoo-1';

const activeProvisions = new Set<number>();

// Map KaroVita configurator module IDs to Odoo 20 Enterprise technical module names
const MODULE_MAP: Record<string, string[]> = {
  account: ['account'],
  activities: ['mail', 'calendar'],
  ai_assistant: ['ai'],
  calendar: ['calendar'],
  contacts: ['contacts'],
  crm: ['crm'],
  helpdesk: ['helpdesk'],
  hr: ['hr'],
  hr_attendance: ['hr_attendance'],
  hr_holidays: ['hr_holidays'],
  hr_payroll: ['hr_payroll'],
  hr_recruitment: ['hr_recruitment'],
  hr_timesheet: ['hr_timesheet'],
  im_livechat: ['im_livechat'],
  knowledge: ['knowledge'],
  loyalty: ['loyalty'],
  mail: ['mail'],
  mass_mailing_sms: ['mass_mailing_sms'],
  project: ['project'],
  sale: ['sale'],
  stock: ['stock'],
  survey: ['survey'],
  survey_feedback: ['survey'],
};

export function mapModulesToOdoo(moduleIds: string[]): string[] {
  const out = new Set<string>(['base', 'web']);
  for (const id of moduleIds || []) {
    const mapped = MODULE_MAP[id];
    if (mapped) {
      mapped.forEach(m => out.add(m));
    }
  }
  return Array.from(out);
}

function getMasterPassword(): string {
  if (process.env.ODOO_MASTER_PASSWORD) {
    return process.env.ODOO_MASTER_PASSWORD.trim();
  }
  try {
    if (fs.existsSync(ODOO_CONF_PATH)) {
      const text = fs.readFileSync(ODOO_CONF_PATH, 'utf-8');
      const match = text.match(/^\s*admin_passwd\s*=\s*(.+)\s*$/m);
      if (match && match[1]) {
        return match[1].trim();
      }
    }
  } catch {
    // ignore fs read errors when running outside VPS
  }
  return '';
}

async function tenantDbExists(dbName: string): Promise<boolean> {
  const resp = await fetch(`${ODOO_URL}/web/database/list`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Host: `${dbName}.${ODOO_BASE_DOMAIN}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params: {}, id: 1 }),
  });
  if (!resp.ok) {
    throw new Error(`Odoo db.list failed (${resp.status})`);
  }
  const data: any = await resp.json();
  if (data.error) {
    throw new Error(data.error?.data?.message || data.error?.message || 'Odoo db.list error');
  }
  return Array.isArray(data.result) && data.result.includes(dbName);
}

async function cloneOdooTemplate(params: {
  dbName: string;
  adminLogin: string;
  adminPassword: string;
  companyName?: string;
  phone?: string;
}): Promise<void> {
  const { dbName, adminLogin, adminPassword, companyName, phone } = params;
  if (!/^[a-z0-9][a-z0-9_-]{1,62}$/.test(dbName)) {
    throw new Error(`Invalid tenant dbName: ${dbName}`);
  }
  if (!/^[a-z0-9][a-z0-9_-]{1,62}$/.test(ODOO_TEMPLATE_DB)) {
    throw new Error(`Invalid template dbName: ${ODOO_TEMPLATE_DB}`);
  }

  // 1. Terminate existing backends on template DB and clone via Postgres
  const terminateSql = `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${ODOO_TEMPLATE_DB}' AND pid <> pg_backend_pid();`;
  const cloneSql = `CREATE DATABASE "${dbName}" TEMPLATE "${ODOO_TEMPLATE_DB}" OWNER odoo;`;

  try {
    await execFileAsync('docker', ['exec', ODOO_DB_CONTAINER, 'psql', '-U', 'odoo', '-d', 'postgres', '-c', terminateSql]);
    await execFileAsync('docker', ['exec', ODOO_DB_CONTAINER, 'psql', '-U', 'odoo', '-d', 'postgres', '-c', cloneSql]);
  } catch (err: any) {
    throw new Error(`Failed to clone template database: ${err?.stderr || err?.message || err}`);
  }

  // 2. Clone filestore directory if it exists
  const srcFs = `/var/lib/odoo/filestore/${ODOO_TEMPLATE_DB}`;
  const dstFs = `/var/lib/odoo/filestore/${dbName}`;
  const cpFsCmd = `if [ -d "${srcFs}" ] && [ ! -d "${dstFs}" ]; then cp -a "${srcFs}" "${dstFs}" && chown -R 1000:1000 "${dstFs}"; fi`;
  try {
    await execFileAsync('docker', ['exec', '-u', 'root', ODOO_APP_CONTAINER, 'sh', '-c', cpFsCmd]);
  } catch {
    // filestore copy is non-blocking if empty
  }

  // 3. Reset admin login/password, company name, phone, unique UUID/secret, and ICP parameters via Odoo ORM
  const configPy = `
import json, sys, uuid
import odoo
import odoo.modules.registry
from odoo.tools import config as odoo_config

payload = json.loads(sys.stdin.read())
odoo_config.parse_config(['-c', '/etc/odoo/odoo.conf', '--log-level=critical'])
reg = odoo.modules.registry.Registry(payload['dbName'])
with reg.cursor() as cr:
    env = odoo.api.Environment(cr, 1, {})
    admin = env['res.users'].browse(2)
    admin.write({
        'login': payload['adminLogin'],
        'password': payload['adminPassword'],
    })
    if admin.partner_id:
        admin.partner_id.write({
            'email': payload['adminLogin'],
            'phone': payload['phone'] or False,
        })
    company = env['res.company'].browse(1)
    if company.exists():
        company.write({
            'name': payload['companyName'] or payload['dbName'],
            'email': payload['adminLogin'],
            'phone': payload['phone'] or False,
        })
    icp = env['ir.config_parameter']
    icp.set_str('database.uuid', str(uuid.uuid1()))
    icp.set_str('database.secret', str(uuid.uuid4()))
    icp.set_str('database.expiration_date', '2099-12-31 23:59:59')
    icp.set_str('web.base.url', payload['webBaseUrl'])
    icp.set_str('web.base.url.freeze', 'True')
    cr.commit()
`;
  const payloadJson = JSON.stringify({
    dbName,
    adminLogin,
    adminPassword,
    companyName: companyName || dbName,
    phone: phone || '',
    webBaseUrl: `https://${dbName}.${ODOO_BASE_DOMAIN}`,
  });
  const runnerPy = `import json, sys\nCODE = ${JSON.stringify(configPy)}\nsys.stdin = __import__('io').StringIO(${JSON.stringify(payloadJson)})\nexec(compile(CODE, '<clone_cfg>', 'exec'))\n`;
  try {
    await execDockerWithStdin(['exec', '-i', '-u', 'odoo', ODOO_APP_CONTAINER, 'python3', '-'], runnerPy);
  } catch (err: any) {
    throw new Error(`Failed to configure cloned database: ${err?.message || err}`);
  }
}

async function createOdooDatabase(params: {
  masterPwd: string;
  dbName: string;
  adminLogin: string;
  adminPassword: string;
  phone?: string;
}) {
  const body = new URLSearchParams({
    master_pwd: params.masterPwd,
    name: params.dbName,
    lang: 'fa_IR',
    password: params.adminPassword,
    login: params.adminLogin,
    country_code: 'IR',
    phone: params.phone || '',
    demo: 'false',
  });

  const resp = await fetch(`${ODOO_URL}/web/database/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    redirect: 'manual',
  });

  if (resp.status !== 303 && resp.status !== 302 && resp.status !== 200) {
    const errText = (await resp.text()).slice(0, 300);
    throw new Error(`Odoo database create failed (${resp.status}): ${errText}`);
  }
}

async function authenticateOdoo(dbName: string, login: string, password: string): Promise<{ cookie: string; uid: number }> {
  const resp = await fetch(`${ODOO_URL}/web/session/authenticate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Host: `${dbName}.${ODOO_BASE_DOMAIN}`,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'call',
      params: { db: dbName, login, password },
      id: 2,
    }),
  });
  const data: any = await resp.json();
  if (data.error || !data.result?.uid) {
    throw new Error(data.error?.data?.message || 'Odoo session authentication failed');
  }
  const setCookie = resp.headers.get('set-cookie') || '';
  const sessionMatch = setCookie.match(/session_id=[^;]+/);
  return {
    cookie: sessionMatch ? sessionMatch[0] : '',
    uid: data.result.uid,
  };
}

async function callOdooKw(dbName: string, cookie: string, model: string, method: string, args: any[], kwargs: Record<string, any> = {}) {
  const resp = await fetch(`${ODOO_URL}/web/dataset/call_kw/${model}/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Host: `${dbName}.${ODOO_BASE_DOMAIN}`,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      method: 'call',
      params: { model, method, args, kwargs },
      id: Date.now(),
    }),
  });
  const data: any = await resp.json();
  if (data.error) {
    throw new Error(data.error?.data?.message || data.error?.message || `Odoo ${model}.${method} error`);
  }
  return data.result;
}

export async function provisionOdooTenant(userId: number, moduleIds: string[]): Promise<void> {
  if (activeProvisions.has(userId)) return;
  activeProvisions.add(userId);

  try {
    const user = db.getUserById(userId);
    const company = db.getCompanyByUserId(userId);
    if (!user || !company || !company.subdomain) {
      return;
    }

    const dbName = company.subdomain.toLowerCase();
    const erpUrl = `https://${dbName}.${ODOO_BASE_DOMAIN}`;
    const adminLogin = (user.email || `${user.mobile}@karovita.ir`).trim();

    company.erp_status = 'provisioning';
    company.erp_db = dbName;
    company.erp_url = erpUrl;
    company.erp_admin_login = adminLogin;
    company.erp_provision_error = undefined;
    db.save();

    const masterPwd = getMasterPassword();
    if (!masterPwd) {
      throw new Error('ODOO_MASTER_PASSWORD not configured on host');
    }

    const exists = await tenantDbExists(dbName);
    const storedPassword = company.erp_admin_password_enc ? decryptSecret(company.erp_admin_password_enc) || '' : '';
    let adminPassword = storedPassword;

    if (!exists) {
      // اگر کاربر رمز خودش را از قبل ثبت کرده باشد، همان رمز روی دیتابیس جدید تنظیم میشود
      adminPassword = storedPassword || `Kv@${crypto.randomBytes(6).toString('hex')}!`;
      const hasTemplate = await tenantDbExists(ODOO_TEMPLATE_DB).catch(() => false);
      if (hasTemplate) {
        await cloneOdooTemplate({
          dbName,
          adminLogin,
          adminPassword,
          companyName: company.name || dbName,
          phone: user.mobile,
        });
      } else {
        await createOdooDatabase({
          masterPwd,
          dbName,
          adminLogin,
          adminPassword,
          phone: user.mobile,
        });
      }
      company.erp_admin_password_enc = encryptSecret(adminPassword);
      db.save();
    }

    const odooModules = mapModulesToOdoo(moduleIds).filter(m => m !== 'base' && m !== 'web');
    if (odooModules.length > 0 && adminPassword) {
      const session = await authenticateOdoo(dbName, adminLogin, adminPassword);
      const found: Array<{ id: number; name: string; state: string }> = await callOdooKw(
        dbName,
        session.cookie,
        'ir.module.module',
        'search_read',
        [[['name', 'in', odooModules], ['state', 'in', ['uninstalled', 'to install']]]],
        { fields: ['id', 'name', 'state'] }
      );
      const idsToInstall = found.map(m => m.id);
      if (idsToInstall.length > 0) {
        await callOdooKw(dbName, session.cookie, 'ir.module.module', 'button_immediate_install', [idsToInstall]);
      }
    }

    company.erp_status = 'active';
    company.erp_provision_error = undefined;
    db.save();
  } catch (err: any) {
    const company = db.getCompanyByUserId(userId);
    if (company) {
      company.erp_status = 'failed';
      company.erp_provision_error = err?.message || 'Provisioning failed';
      db.save();
    }
    console.error('[OdooProvisioner] Error for user', userId, err?.message || err);
  } finally {
    activeProvisions.delete(userId);
  }
}

export function triggerProvisionForUser(userId: number, moduleIds: string[]): void {
  setImmediate(() => {
    provisionOdooTenant(userId, moduleIds).catch(err => {
      console.error('[OdooProvisioner] Unhandled background error:', err);
    });
  });
}

export async function getTenantInitialCredentials(userId: number): Promise<{ login: string; password: string | null }> {
  const user = db.getUserById(userId);
  const company = db.getCompanyByUserId(userId);
  const login = company?.erp_admin_login || user?.email || (user ? `${user.mobile}@karovita.ir` : '');
  const password = company?.erp_admin_password_enc ? decryptSecret(company.erp_admin_password_enc) : null;
  return { login, password };
}

export async function updateOdooUserCredentials(
  userId: number,
  newEmail: string,
  newPassword: string
): Promise<{ syncedToOdoo: boolean }> {
  const user = db.getUserById(userId);
  if (!user) throw new Error('کاربر یافت نشد.');

  let company = db.getCompanyByUserId(userId);
  const oldLogin = company?.erp_admin_login || user.email || `${user.mobile}@karovita.ir`;
  const oldPassword = company?.erp_admin_password_enc ? decryptSecret(company.erp_admin_password_enc) : null;

  user.email = newEmail;
  user.updated_at = new Date().toISOString();

  const encryptedPwd = encryptSecret(newPassword);
  if (company) {
    company.erp_admin_password_enc = encryptedPwd;
    company.erp_admin_login = newEmail;
    company.updated_at = new Date().toISOString();
  } else {
    company = db.upsertCompany(user.id, '', '', 1, {
      erp_admin_login: newEmail,
      erp_admin_password_enc: encryptedPwd,
      erp_status: 'pending',
    });
  }
  db.save();

  let syncedToOdoo = false;
  if (company?.subdomain && oldPassword) {
    const dbName = company.subdomain.toLowerCase();
    try {
      const exists = await tenantDbExists(dbName);
      if (exists) {
        const session = await authenticateOdoo(dbName, oldLogin, oldPassword);
        await callOdooKw(
          dbName,
          session.cookie,
          'res.users',
          'write',
          [[session.uid], { login: newEmail, email: newEmail, password: newPassword }]
        );
        syncedToOdoo = true;
      }
    } catch (err: any) {
      console.error('[OdooCredentialsSync] Error syncing credentials for user', userId, err?.message || err);
    }
  }

  return { syncedToOdoo };
}

export async function createOdooSessionForUser(userId: number): Promise<{
  needsCredentials?: boolean;
  sessionId?: string;
  erpUrl?: string;
}> {
  const user = db.getUserById(userId);
  const company = db.getCompanyByUserId(userId);
  if (!user || !company?.subdomain) {
    throw new Error('دامنه اختصاصی برای این حساب ثبت نشده است.');
  }

  const dbName = company.subdomain.toLowerCase();
  const erpUrl = `https://${dbName}.${ODOO_BASE_DOMAIN}/web`;
  const hasEmail = Boolean(user.email && user.email.trim());
  const password = company.erp_admin_password_enc ? decryptSecret(company.erp_admin_password_enc) : null;

  if (!hasEmail || !password) {
    return { needsCredentials: true, erpUrl };
  }

  const login = (company.erp_admin_login || user.email || `${user.mobile}@karovita.ir`).trim();
  const session = await authenticateOdoo(dbName, login, password);
  const match = session.cookie.match(/session_id=([^;]+)/);
  if (!match || !match[1]) {
    throw new Error('دریافت نشست ورود از سرور ERP ناموفق بود.');
  }

  return {
    sessionId: match[1],
    erpUrl,
  };
}
