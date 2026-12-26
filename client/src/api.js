export async function api(path, method = 'GET', data, account) {
  let response;
  try {
    response = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(account ? { 'X-Sweety-Account': String(account) } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    });
  } catch {
    throw new Error('Could not reach Sweety. Check your connection and try again.');
  }
  if (response.status === 204) return;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'The API is unavailable. Check that the server is running.');
    error.status = response.status;
    throw error;
  }
  return result;
}
