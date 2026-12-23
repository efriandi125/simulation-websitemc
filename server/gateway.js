const BASE = process.env.GATEWAY_URL || 'http://localhost:8020';
const call = (path, options) => fetch(BASE + path, { ...options, signal: AbortSignal.timeout(10000) });

export async function charge(body) {
  const res = await call('/api/v1/payments', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await res.json();
  if (!['success', 'failed'].includes(result.status)) throw new Error('Respons gateway tidak dikenal');
  return result;
}

export async function findSuccess(referenceId) {
  const res = await call('/api/v1/payments?status=SUCCESS');
  if (!res.ok) throw new Error('Gagal cek status');
  return (await res.json()).find((t) => t.reference_id === referenceId);
}

export async function refund(transactionId, body) {
  const res = await call(`/api/v1/payments/${encodeURIComponent(transactionId)}/refund`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await res.json();
  if (result.status !== 'success') throw new Error(result.message || 'Endpoint refund gateway belum dipasang');
  return result.data.transaction_id;
}

export async function disburse(body) {
  const res = await call('/api/v1/payments/disbursements', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await res.json();
  if (result.status === 'success') return result.data.transaction_id;
  const error = new Error(result.message || 'Gateway belum mendukung pencairan');
  error.rejected = res.status >= 400 && res.status < 500; // pasti ditolak, dana tidak berpindah
  throw error;
}
