import { config } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const TIMEOUT_MS = 15000;

async function callGateway(url, options) {
  try {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return await res.json();
  } catch (err) {
    console.error('SSLCommerz request failed:', err.message);
    throw new ApiError(502, 'Payment gateway is not responding, try again');
  }
}

// Step 1: open a payment session. SSLCommerz answers with the page to send the user to.
export function createSession(fields) {
  const { storeId, storePassword, baseUrl } = config.sslcz;
  if (!storeId || !storePassword) throw new ApiError(503, 'Payments are not configured');
  return callGateway(`${baseUrl}/gwprocess/v4/api.php`, {
    method: 'POST',
    // URLSearchParams sends application/x-www-form-urlencoded, which the gateway expects.
    body: new URLSearchParams({ store_id: storeId, store_passwd: storePassword, ...fields }),
  });
}

// Step 2: ask SSLCommerz itself whether a payment really happened.
export function validatePayment(valId) {
  const { storeId, storePassword, baseUrl } = config.sslcz;
  const query = new URLSearchParams({
    val_id: valId,
    store_id: storeId,
    store_passwd: storePassword,
    format: 'json',
  });
  return callGateway(`${baseUrl}/validator/api/validationserverAPI.php?${query}`);
}
