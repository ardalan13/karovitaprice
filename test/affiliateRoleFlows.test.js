import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../server/db.ts';
import { planReferralLink } from '../server/affiliate/referralLinkPolicy.ts';
import { commissionCategoryForTransaction, walletTransactionTypeLabel } from '../server/affiliate/walletService.ts';
import { registerReferral } from '../server/referralService.ts';
import { attributePaidOrderToAgent } from '../server/affiliate/onlineAttribution.ts';
import { getWalletSummary, getAdminFinanceReport } from '../server/affiliate/walletService.ts';
import { ensureSalesManagerCode } from '../server/affiliate/managerCodeService.ts';

const NOW = '2026-01-01T00:00:00.000Z';
const MANAGED_ARRAYS = [
  'users', 'orders', 'affiliateSales', 'wallets', 'walletTransactions',
  'notifications', 'subscriptions', 'packages', 'affiliateApplications', 'payoutRequests',
  'agentReferralCodeHistory',
];
const MANAGED_COUNTERS = ['nextWalletId', 'nextWalletTxId', 'nextAffiliateSaleId', 'nextNotificationId'];

function makeUser(id, overrides = {}) {
  return {
    id,
    mobile: `091200000${String(id).padStart(2, '0')}`,
    first_name: `کاربر${id}`,
    last_name: null,
    name: null,
    email: null,
    job_title: null,
    role: 'user',
    status: 'active',
    is_active: true,
    affiliate_role: 'user',
    referral_code: null,
    agent_referral_code: null,
    sales_manager_code: null,
    agent_referred_by: null,
    parent_manager_id: null,
    created_at: NOW,
    updated_at: NOW,
    ...overrides,
  };
}

function seedPaidOrder(id, userId, amount = 1_000_000) {
  const order = {
    id,
    user_id: userId,
    status: 'paid',
    final_amount: amount,
    amount,
    order_number: `TEST-ORD-${id}`,
    created_at: NOW,
    updated_at: NOW,
  };
  db.orders.push(order);
  return order;
}

let backup;
let originalSave;

beforeEach(() => {
  backup = {
    arrays: Object.fromEntries(MANAGED_ARRAYS.map((k) => [k, db[k]])),
    counters: Object.fromEntries(MANAGED_COUNTERS.map((k) => [k, db[k]])),
    commissionSettings: db.affiliateCommissionSettings,
  };
  originalSave = db.saveToFile;
  db.saveToFile = () => {};
  for (const key of MANAGED_ARRAYS) db[key] = [];
  db.nextWalletId = 1;
  db.nextWalletTxId = 1;
  db.nextAffiliateSaleId = 1;
  db.nextNotificationId = 1;
  db.affiliateCommissionSettings = {
    agent_commission_rate: 20,
    manager_commission_rate: 5,
    team_incentive_rate: 0,
    min_withdrawal_amount: 100_000,
  };
});

afterEach(() => {
  db.saveToFile = originalSave;
  for (const key of MANAGED_ARRAYS) db[key] = backup.arrays[key];
  for (const key of MANAGED_COUNTERS) db[key] = backup.counters[key];
  db.affiliateCommissionSettings = backup.commissionSettings;
});

describe('نقش‌محوری کد مدیر فروش در ثبت‌نام', () => {
  it('کاربر عادی با کد مدیر فروش مشتری مستقیم مدیر می‌شود و فقط پورسانت مستقیم می‌گیرد', () => {
    const manager = makeUser(10, {
      first_name: 'مدیر',
      affiliate_role: 'manager',
      agent_referral_code: 'MGR10',
      sales_manager_code: 'MGR10',
    });
    const customer = makeUser(20, { first_name: 'مشتری' });
    db.users.push(manager, customer);

    const res = registerReferral(customer.id, 'mgr10');
    assert.equal(res.success, true);
    assert.equal(res.data.kind, 'sales_manager');
    assert.equal(customer.agent_referred_by, 10);
    assert.equal(customer.parent_manager_id ?? null, null);

    seedPaidOrder(101, customer.id);
    const attributed = attributePaidOrderToAgent(101);
    assert.equal(attributed.created, true);
    assert.equal(attributed.sale.agent_id, manager.id);

    const txs = db.walletTransactions.filter((t) => t.sale_id === attributed.sale.id);
    assert.equal(txs.length, 1);
    assert.equal(txs[0].user_id, manager.id);
    assert.equal(txs[0].type, 'DIRECT_COMMISSION');
    assert.equal(txs[0].commission_category, 'direct');
    assert.equal(txs[0].amount, 200_000);

    const wallet = getWalletSummary(manager.id);
    assert.equal(wallet.direct_commission_total, 200_000);
    assert.equal(wallet.team_commission_total, 0);

    const report = getAdminFinanceReport();
    const managerRow = report.rows.find((r) => r.user_id === manager.id);
    assert.ok(managerRow);
    assert.equal(managerRow.direct_commission_total, 200_000);
    assert.equal(managerRow.team_commission_total, 0);
    assert.equal(report.summary.team_commission_total, 0);
  });

  it('نماینده با کد مدیر عضو تیم می‌شود؛ فروش مشتری او پورسانت مستقیم و تیمی جدا ایجاد می‌کند', () => {
    const manager = makeUser(10, {
      first_name: 'مدیر',
      affiliate_role: 'manager',
      agent_referral_code: 'MGR10',
      sales_manager_code: 'MGR10',
    });
    const agent = makeUser(30, {
      first_name: 'نماینده',
      affiliate_role: 'agent',
      agent_referral_code: 'AGT30',
    });
    const customer = makeUser(40, { first_name: 'مشتری' });
    db.users.push(manager, agent, customer);

    const joinTeam = registerReferral(agent.id, 'MGR10');
    assert.equal(joinTeam.success, true);
    assert.equal(joinTeam.data.kind, 'sales_manager');
    assert.equal(agent.parent_manager_id, 10);
    assert.equal(agent.agent_referred_by, null);

    const customerRef = registerReferral(customer.id, 'agt30');
    assert.equal(customerRef.success, true);
    assert.equal(customerRef.data.kind, 'agent');
    assert.equal(customer.agent_referred_by, agent.id);
    assert.equal(customer.parent_manager_id ?? null, null);

    seedPaidOrder(202, customer.id);
    const attributed = attributePaidOrderToAgent(202);
    assert.equal(attributed.created, true);
    assert.equal(attributed.sale.agent_id, agent.id);

    const txs = db.walletTransactions.filter((t) => t.sale_id === attributed.sale.id);
    const direct = txs.find((t) => t.type === 'DIRECT_COMMISSION');
    const team = txs.find((t) => t.type === 'MANAGER_COMMISSION');
    assert.ok(direct);
    assert.ok(team);
    assert.equal(direct.user_id, agent.id);
    assert.equal(direct.commission_category, 'direct');
    assert.equal(direct.amount, 200_000);
    assert.equal(team.user_id, manager.id);
    assert.equal(team.commission_category, 'team');
    assert.equal(team.amount, 50_000);

    const agentWallet = getWalletSummary(agent.id);
    assert.equal(agentWallet.direct_commission_total, 200_000);
    assert.equal(agentWallet.team_commission_total, 0);
    const managerWallet = getWalletSummary(manager.id);
    assert.equal(managerWallet.direct_commission_total, 0);
    assert.equal(managerWallet.team_commission_total, 50_000);

    const report = getAdminFinanceReport();
    const agentRow = report.rows.find((r) => r.user_id === agent.id);
    const managerRow = report.rows.find((r) => r.user_id === manager.id);
    assert.equal(agentRow.direct_commission_total, 200_000);
    assert.equal(agentRow.team_commission_total, 0);
    assert.equal(managerRow.direct_commission_total, 0);
    assert.equal(managerRow.team_commission_total, 50_000);
    assert.equal(report.summary.direct_commission_total, 200_000);
    assert.equal(report.summary.team_commission_total, 50_000);
  });

  it('کد مدیر یکپارچه می‌شود و کد قدیمی به‌عنوان alias در دسترس می‌ماند', () => {
    const manager = makeUser(10, {
      first_name: 'مدیر قدیمی',
      affiliate_role: 'manager',
      agent_referral_code: 'NEW10',
      sales_manager_code: 'OLD10',
    });
    const customer = makeUser(21, { first_name: 'مشتری' });
    db.users.push(manager, customer);

    const canonical = ensureSalesManagerCode(manager);
    assert.equal(canonical, 'NEW10');
    assert.equal(manager.agent_referral_code, 'NEW10');
    assert.equal(manager.sales_manager_code, 'NEW10');
    assert.deepEqual(manager.legacy_sales_manager_codes, ['OLD10']);

    const res = registerReferral(customer.id, 'old10');
    assert.equal(res.success, true);
    assert.equal(res.data.kind, 'sales_manager');
    assert.equal(customer.agent_referred_by, manager.id);
  });

  it('عضویت نماینده در تیم مدیر دیگر بازنویسی نمی‌شود', () => {
    const manager = makeUser(10, {
      affiliate_role: 'manager',
      agent_referral_code: 'MGR10',
      sales_manager_code: 'MGR10',
    });
    const agent = makeUser(31, {
      affiliate_role: 'agent',
      agent_referral_code: 'AGT31',
      parent_manager_id: 11,
    });
    db.users.push(manager, agent);

    const res = registerReferral(agent.id, 'MGR10');
    assert.equal(res.success, false);
    assert.match(res.message, /مدیر فروش دیگری/);
    assert.equal(agent.parent_manager_id, 11);
  });
});

describe('ثبت کد معرف پس از خرید پرداخت‌شده', () => {
  it('سفارش پرداخت‌شده قبلی را یک‌بار به نماینده و مدیر منتسب می‌کند و پورسانت تکراری نمی‌سازد', () => {
    const manager = makeUser(10, {
      first_name: 'مدیر',
      affiliate_role: 'manager',
      agent_referral_code: 'MGR10',
      sales_manager_code: 'MGR10',
    });
    const agent = makeUser(30, {
      first_name: 'نماینده',
      affiliate_role: 'agent',
      agent_referral_code: 'AGT30',
      parent_manager_id: 10,
    });
    const customer = makeUser(40, { first_name: 'مشتری' });
    db.users.push(manager, agent, customer);

    seedPaidOrder(303, customer.id);

    const before = attributePaidOrderToAgent(303);
    assert.equal(before.created, false);
    assert.equal(before.reason, 'no_agent_referral');
    assert.equal(db.affiliateSales.length, 0);
    assert.equal(db.walletTransactions.length, 0);

    const linked = registerReferral(customer.id, 'AGT30');
    assert.equal(linked.success, true);
    assert.equal(linked.data.kind, 'agent');
    assert.equal(customer.agent_referred_by, agent.id);

    const sales = db.affiliateSales.filter((s) => Number(s.order_id) === 303);
    assert.equal(sales.length, 1);
    assert.equal(sales[0].agent_id, agent.id);
    assert.equal(sales[0].status, 'verified');

    const txs = db.walletTransactions.filter((t) => t.sale_id === sales[0].id);
    assert.equal(txs.length, 2);
    const direct = txs.find((t) => t.type === 'DIRECT_COMMISSION');
    const team = txs.find((t) => t.type === 'MANAGER_COMMISSION');
    assert.ok(direct);
    assert.ok(team);
    assert.equal(direct.user_id, agent.id);
    assert.equal(direct.amount, 200_000);
    assert.equal(direct.commission_category, 'direct');
    assert.equal(team.user_id, manager.id);
    assert.equal(team.source_agent_id, agent.id);
    assert.equal(team.amount, 50_000);
    assert.equal(team.commission_category, 'team');

    const again = attributePaidOrderToAgent(303);
    assert.equal(again.created, false);
    assert.equal(again.reason, 'already_attributed');
    const secondLink = registerReferral(customer.id, 'AGT30');
    assert.equal(secondLink.success, false);
    assert.equal(db.affiliateSales.filter((s) => Number(s.order_id) === 303).length, 1);
    assert.equal(db.walletTransactions.filter((t) => t.sale_id === sales[0].id).length, 2);
  });

  it('اتصال نماینده به تیم مدیر، خرید شخصی قبلی او را عقب‌گرد پورسانت نمی‌کند', () => {
    const manager = makeUser(10, {
      affiliate_role: 'manager',
      agent_referral_code: 'MGR10',
      sales_manager_code: 'MGR10',
    });
    const agent = makeUser(50, {
      affiliate_role: 'agent',
      agent_referral_code: 'AGT50',
      parent_manager_id: null,
    });
    db.users.push(manager, agent);
    seedPaidOrder(404, agent.id);

    const joined = registerReferral(agent.id, 'MGR10');
    assert.equal(joined.success, true);
    assert.equal(joined.data.kind, 'sales_manager');
    assert.equal(agent.parent_manager_id, manager.id);
    assert.equal(db.affiliateSales.filter((s) => Number(s.order_id) === 404).length, 0);
    assert.equal(db.walletTransactions.length, 0);
  });
});

describe('سیاست خالص نقش‌محور و تفکیک نوع تراکنش', () => {
  it('کد مدیر برای کاربر در انتظار نمایندگی مشتری مستقیم است و اتصال تیمی تکرار agent_referred_by را پاک می‌کند', () => {
    const manager = { id: 10, effective_role: 'manager' };
    const pending = { id: 50, effective_role: 'pending_agent' };
    const directPlan = planReferralLink(manager, pending);
    assert.equal(directPlan.ok, true);
    assert.equal(directPlan.relation, 'direct_customer');
    assert.equal(directPlan.updates.agent_referred_by, 10);

    const linkedAgent = {
      id: 51,
      effective_role: 'agent',
      agent_referred_by: 10,
      parent_manager_id: null,
    };
    const teamPlan = planReferralLink(manager, linkedAgent);
    assert.equal(teamPlan.ok, true);
    assert.equal(teamPlan.relation, 'team_member');
    assert.equal(teamPlan.updates.parent_manager_id, 10);
    assert.equal(teamPlan.updates.agent_referred_by, null);
  });

  it('تراکنش‌های قدیمی بدون commission_category بر اساس نوع و source_agent_id تشخیص داده می‌شوند', () => {
    assert.equal(commissionCategoryForTransaction({ type: 'DIRECT_COMMISSION' }), 'direct');
    assert.equal(commissionCategoryForTransaction({ type: 'MANAGER_COMMISSION' }), 'team');
    assert.equal(
      commissionCategoryForTransaction({ type: 'COMMISSION_REVERSAL', source_agent_id: 30 }),
      'team'
    );
    assert.equal(
      commissionCategoryForTransaction({ type: 'COMMISSION_REVERSAL', source_agent_id: null }),
      'direct'
    );
    assert.equal(
      walletTransactionTypeLabel({ type: 'COMMISSION_REVERSAL', source_agent_id: 30 }),
      'برگشت پورسانت تیمی مدیر فروش'
    );
    assert.equal(
      walletTransactionTypeLabel({ type: 'COMMISSION_REVERSAL', source_agent_id: null }),
      'برگشت پورسانت مستقیم نمایندگی'
    );
  });
});
