// ==============================================================================
// Test Suite: WhatsApp Authentication & Plan Activation Verification
// ==============================================================================

const BASE_URL = process.env.TEST_URL || 'http://localhost:3000';

async function run() {
  console.log(`[TEST] Testing WhatsApp Developer Auth & Plan Activation against ${BASE_URL}...`);

  // 1. Test Request OTP
  const testPhone = '03001234567';
  const testEmail = 'developer@muvlk.dev';

  console.log(`[TEST 1] Requesting OTP for phone ${testPhone}...`);
  const reqRes = await fetch(`${BASE_URL}/api/auth/wa/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: testPhone, email: testEmail }),
  });

  if (!reqRes.ok) {
    throw new Error(`Request OTP failed: status ${reqRes.status} - ${await reqRes.text()}`);
  }

  const reqData = await reqRes.json();
  console.log(`[TEST 1] Result:`, reqData);
  if (!reqData.success || (!reqData.code && !reqData.devCode)) {
    throw new Error(`OTP code was not returned in response: ${JSON.stringify(reqData)}`);
  }

  const otpCode = reqData.code || reqData.devCode;

  // 2. Test Verify OTP
  console.log(`[TEST 2] Verifying OTP code ${otpCode}...`);
  const verifyRes = await fetch(`${BASE_URL}/api/auth/wa/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: testPhone, code: otpCode, email: testEmail }),
  });

  if (!verifyRes.ok) {
    throw new Error(`Verify OTP failed: status ${verifyRes.status} - ${await verifyRes.text()}`);
  }

  const verifyData = await verifyRes.json();
  console.log(`[TEST 2] Verify Result:`, verifyData);
  const setCookie = verifyRes.headers.get('set-cookie');
  console.log(`[TEST 2] Session Cookie issued:`, Boolean(setCookie));

  // 3. Test Plan Activation via WhatsApp
  console.log(`[TEST 3] Testing WhatsApp Plan Activation...`);
  const actRes = await fetch(`${BASE_URL}/api/v1/billing/wa-activate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: testEmail,
      phone: testPhone,
      planId: 'team',
      transactionId: 'EP-TRX-94821',
      method: 'easypaisa',
    }),
  });

  if (!actRes.ok) {
    throw new Error(`Plan activation failed: status ${actRes.status} - ${await actRes.text()}`);
  }

  const actData = await actRes.json();
  console.log(`[TEST 3] Activation Result:`, actData);
  if (!actData.success || actData.plan !== 'team') {
    throw new Error(`Plan activation mismatch: expected team, got ${actData.plan}`);
  }

  // 4. Test Session with cookie
  console.log(`[TEST 4] Testing /api/auth/session with session cookie...`);
  const sessionRes = await fetch(`${BASE_URL}/api/auth/session`, {
    headers: {
      Cookie: setCookie ? setCookie.split(';')[0] : '',
    },
  });
  const sessionData = await sessionRes.json();
  console.log(`[TEST 4] Session Data:`, sessionData);

  if (!sessionData.authed || sessionData.authMethod !== 'whatsapp') {
    throw new Error(`Session verification failed: ${JSON.stringify(sessionData)}`);
  }

  console.log(`\n🎉 ALL 4 WHATSAPP AUTH & BILLING INTEGRATION TESTS PASSED 100%!`);
}

run().catch((err) => {
  console.error(`❌ Test failed:`, err);
  process.exit(1);
});
