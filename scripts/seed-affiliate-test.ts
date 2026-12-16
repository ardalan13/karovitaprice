import { db, User } from '../server/db';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';

// Reset to a clean known state for testing
console.log('[Seed] Starting affiliate test data seed...');

const passwordHash = await bcrypt.hash('secret123', 10);

// 1. Ensure admin exists (id: 1) - already in DB as Ardalan
const admin = db.getUserById(1);
if (admin) {
  admin.password_hash = passwordHash;
  admin.updated_at = new Date().toISOString();
  console.log('[Seed] Admin user (id:1) password set to: secret123');
} else {
  console.log('[Seed] ERROR: Admin user not found!');
  process.exit(1);
}

// 2. Create regular user (will become agent after approval)
const regularPhone = '09120009988';
let regularUser = db.getUserByMobile(regularPhone);
if (!regularUser) {
  const parts = 'تست نماینده'.split(/\s+/);
  regularUser = db.createUser(regularPhone, 'user');
  regularUser.name = 'تست نماینده';
  regularUser.first_name = parts[0] || 'تست';
  regularUser.last_name = parts.slice(1).join(' ') || null;
  regularUser.email = 'agent-test@karovita.local';
  regularUser.status = 'active';
  regularUser.is_active = true;
  regularUser.mobile_verified_at = new Date().toISOString();
  regularUser.affiliate_role = 'user';
  regularUser.parent_manager_id = null;
  regularUser.password_hash = passwordHash;
  regularUser.updated_at = new Date().toISOString();
  db.saveToFile();
  console.log('[Seed] Created regular user:', regularUser.id, regularUser.mobile);
} else {
  regularUser.password_hash = passwordHash;
  regularUser.updated_at = new Date().toISOString();
  console.log('[Seed] Regular user exists:', regularUser.id, regularUser.mobile);
}

// 3. Submit agent request for regular user (simulate user submitting form)
// ایدی‌پوتنت: اگر نماینده قبلاً تایید شده، از این مرحله عبور کن
const alreadyAffiliate = regularUser.affiliate_role === 'agent' || regularUser.affiliate_role === 'manager';
if (alreadyAffiliate) {
  console.log('[Seed] Regular user already affiliate, skipping request/approval. code:', regularUser.referral_code);
}
const { submitAgentRequest } = await import('../server/affiliate/applicationService');
const testCardDir = path.join(process.cwd(), 'data', 'national_id_cards');
fs.mkdirSync(testCardDir, { recursive: true });
const testCardName = `user-${regularUser.id}-seed.png`;
const testCardPath = path.join(testCardDir, testCardName);
fs.writeFileSync(testCardPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64'), { mode: 0o600 });
regularUser.national_code = '0499370899';
regularUser.national_id_card_path = `data/national_id_cards/${testCardName}`;
regularUser.national_id_card_mime = 'image/png';
const agentReq = alreadyAffiliate ? null : submitAgentRequest({
  user_id: regularUser.id,
  full_name: 'تست نماینده',
  national_code: '0499370899',
  national_id_card: { mime: 'image/png', path: regularUser.national_id_card_path },
  city: 'بابل',
  activity_field: 'فروش نرم‌افزار و CRM',
  description: 'سابقه ۳ ساله فروش نرم‌افزاری، شبکه مشتریان در شمال',
});
if (agentReq && !agentReq.ok) {
  console.log('[Seed] Agent request failed:', agentReq.error);
  process.exit(1);
} else if (agentReq) {
  console.log('[Seed] Agent request submitted, app id:', agentReq.application.id);
}

// 4. Admin approves agent request
const { reviewAffiliateRequest } = await import('../server/affiliate/adminService');
if (agentReq) {
  const approveAgent = await reviewAffiliateRequest(agentReq.application.id, 1, 'approved', 'مصوب مدیریت');
  if (!approveAgent.ok) {
    console.log('[Seed] Approve agent failed:', approveAgent.error);
  } else {
    console.log('[Seed] Agent approved, referral code:', approveAgent.user.referral_code);
  }
}

// 5. Create 3 referral sales for the agent (2 verified, 1 pending)
const { createReferralSale } = await import('../server/affiliate/salesService');

const sale1 = createReferralSale({
  agent_id: regularUser.id,
  customer_name: 'مشتری اول - احمد محمدی',
  customer_phone: '09121110001',
  product_name: 'پکیج پرواز کارویتا',
  invoice_amount: 1099000,
  invoice_ref: 'INV-1001',
  created_by: 1, // admin creates verified
  source: 'manual',
  auto_verify: true,
});
console.log('[Seed] Sale 1 (verified):', sale1.ok ? sale1.sale.id : sale1.error);

const sale2 = createReferralSale({
  agent_id: regularUser.id,
  customer_name: 'مشتری دوم - فاطمه احمدی',
  customer_phone: '09121110002',
  product_name: 'پکیج صعود کارویتا',
  invoice_amount: 4899000,
  invoice_ref: 'INV-1002',
  created_by: 1,
  source: 'manual',
  auto_verify: true,
});
console.log('[Seed] Sale 2 (verified):', sale2.ok ? sale2.sale.id : sale2.error);

const sale3 = createReferralSale({
  agent_id: regularUser.id,
  customer_name: 'مشتری سوم - رضا رضایی',
  customer_phone: '09121110003',
  product_name: 'پکیج تیک‌آف کارویتا',
  invoice_amount: 799000,
  invoice_ref: 'INV-1003',
  created_by: regularUser.id, // agent creates, pending verification
  source: 'manual',
  auto_verify: false,
});
console.log('[Seed] Sale 3 (pending):', sale3.ok ? sale3.sale.id : sale3.error);

// 6. Create a manager user (already upgraded)
const managerPhone = '09120008877';
let managerUser = db.getUserByMobile(managerPhone);
if (!managerUser) {
  managerUser = db.createUser(managerPhone, 'user');
  managerUser.name = 'تست مدیر فروش';
  managerUser.first_name = 'تست';
  managerUser.last_name = 'مدیر';
  managerUser.email = 'manager-test@karovita.local';
  managerUser.status = 'active';
  managerUser.is_active = true;
  managerUser.mobile_verified_at = new Date().toISOString();
  managerUser.affiliate_role = 'manager';
  managerUser.parent_manager_id = null;
  managerUser.password_hash = passwordHash;
  managerUser.updated_at = new Date().toISOString();
  db.saveToFile();
  console.log('[Seed] Created manager user:', managerUser.id);
} else {
  managerUser.password_hash = passwordHash;
  managerUser.updated_at = new Date().toISOString();
  console.log('[Seed] Manager user exists:', managerUser.id);
}

// 7. اتصال نماینده به مدیر فروش (برای تست پورسانت مدیریت شبکه)
const { assignParentManager } = await import('../server/affiliate/hierarchyService');
const assignRes = assignParentManager(regularUser.id, managerUser.id);
console.log('[Seed] Agent -> Manager assignment:', assignRes.ok ? 'OK' : assignRes.error);

// 8. یک خرید در انتظار تایید برای تست واریز هم‌زمان پورسانت به کیف پول نماینده و مدیر
const sale4 = createReferralSale({
  agent_id: regularUser.id,
  customer_name: 'مشتری چهارم - خرید آماده تایید',
  customer_phone: '09121110004',
  product_name: 'پکیج سازمانی کارویتا',
  invoice_amount: 5000000,
  invoice_ref: 'INV-1004',
  created_by: regularUser.id,
  source: 'manual',
  auto_verify: false,
});
console.log('[Seed] Sale 4 (pending - برای تست تایید و پورسانت دوطرفه):', sale4.ok ? sale4.sale.id : sale4.error);

// Summary
const allUsers = db.users.filter(u => !u.deleted_at);
console.log('\n=== SEED SUMMARY ===');
console.log('Total users:', allUsers.length);
for (const u of allUsers) {
  const role = u.role === 'admin' ? 'admin' : (u.affiliate_role || 'user');
  console.log(`  id:${u.id} | ${u.mobile} | ${role} | ${u.first_name} ${u.last_name || ''} | code:${u.referral_code || '-'}`);
}
const sales = db.affiliateSales;
console.log('\nTotal sales:', sales.length);
for (const s of sales) {
  console.log(`  id:${s.id} | agent:${s.agent_id} | ${s.customer_name} | ${s.status} | ${s.invoice_amount}`);
}
// 9. Backfill پورسانت برای فروش‌های تاییدشده قدیمی این دو کاربر (ایدی‌پوتنت، بدون واریز تکراری)
const { settleCommissionsForSale, getWalletSummary } = await import('../server/affiliate/walletService');
for (const s of db.affiliateSales.filter(x => x.status === 'verified' && (x.agent_id === regularUser.id || x.agent_id === managerUser.id))) {
  settleCommissionsForSale(s);
}
console.log('\nWallet summary:');
for (const uid of [regularUser.id, managerUser.id]) {
  const w = getWalletSummary(uid);
  console.log(`  user:${uid} | available:${w.available_balance} | pending:${w.pending_balance} | locked:${w.locked_balance} | earned:${w.total_earned}`);
}
console.log('\n[Seed] Done. Test credentials:');
console.log('  Admin:      09111273476 / secret123');
console.log('  Agent:      09120009988 / secret123  (2 verified + 1 pending)');
console.log('  Manager:    09120008877 / secret123');
