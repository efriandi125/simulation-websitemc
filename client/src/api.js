export const rupiah = (n) => 'Rp' + n.toLocaleString('id-ID');

export async function api(path, body, token) {
  const res = await fetch('/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Server tidak bisa dihubungi');
  return data;
}

export const statusText = (b) =>
  b.cancelled ? (b.refundStatus === 'refunded' ? 'REFUND' : 'Dibatalkan') :
  b.settleStatus === 'paid' ? 'Lunas'
  : b.status === 'paid' ? (b.settleStatus === 'processing' ? 'Pelunasan diproses' : 'DP dibayar')
  : b.status === 'processing' ? 'DP diproses' : 'Belum dibayar';
