// Ten changes Plaid marked "Breaking" in its own notes that would affect a customer who last looked in December 2025.
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {}; require('../data/plaid.js');
const { changes } = window.PLAID.from[0];
const NOTES = [
  ['1.851.0', '/business_verification/create', 'nullable-on', 'risk_check.score'],
  ['1.829.0', '/business_verification/create', 'added-required', 'template_id'],
  ['1.789.0', '/cra/check_report/lend_score/get', 'enum-removed', 'options.lend_score_version'],
  ['1.778.0', '/sandbox/income/fire_webhook', 'enum-removed', 'verification_status'],
  ['1.778.0', '/sandbox/transfer/repayment/simulate', 'endpoint-removed'],
  ['1.753.0', '/link_delivery/create', 'endpoint-removed'],
  ['1.738.0', '/processor/token/create', 'enum-removed', 'processor'],
  ['1.730.0', '/protect/event/send', 'removed', 'event.protect_session_id'],
  ['1.697.0', '/link/token/get', 'removed', 'link_sessions[].results.protect_results'],
  ['1.691.0', '/cra/check_report/verification/pdf/get', 'removed', 'report_type'],
];
for (const [version, endpoint, kind, field] of NOTES) {
  test(`finds the change from ${version} on ${endpoint}`, () => assert.ok((changes[endpoint] || []).some((c) => c.kind === kind && (!field || c.field === field))));
}
