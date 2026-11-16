// BoxBuddyProxySupabase.js — JWT-forwarding version
// Proxies /boxes/* -> <SUPABASE_URL>/rest/v1/boxes*
// Forwards user's Authorization header; adds anon apikey; strips dangerous headers.

export const handler = async (event) => {
  console.log('START BoxBuddyProxySupabase')
  console.debug("Incoming headers:", event.headers);
  try {
    const supabaseUrl = process.env.SUPABASE_URL // e.g. https://xyz.supabase.co
    const anonKey = process.env.SUPABASE_API_KEY

    const method = event.requestContext?.http?.method || event.httpMethod || 'GET'
    const rawPath = event.rawPath || event.requestContext?.http?.path || ''
    const rawQuery = event.rawQueryString || ''

    // Map /boxes/* -> /rest/v1/boxes*
    let proxyPath = rawPath.replace(/^\/boxes(?!\/rest\/v1)/, '/rest/v1/boxes')
    if (proxyPath.endsWith('/')) proxyPath = proxyPath.slice(0, -1)
    const targetUrl = `${supabaseUrl}${proxyPath}${rawQuery ? `?${rawQuery}` : ''}`

    // Clean incoming headers; never forward host or content-length
    const { host, Host, HOST, 'content-length': _cl, 'Content-Length': _CL, ...incoming } = event.headers || {}

    // Ensure required headers
    const proxiedHeaders = {
      ...incoming,
      apikey: anonKey,
      'content-type': 'application/json'
    }

    // Ensure we keep the user's Authorization (JWT) if provided
    // If none provided, we DO NOT fall back to service key (security)
    if (!proxiedHeaders.Authorization && !proxiedHeaders.authorization) {
      console.warn('No Authorization header present on request')
    }

    const isGetOrHead = method === 'GET' || method === 'HEAD'
    let requestBody
    if (!isGetOrHead) {
      requestBody = event.isBase64Encoded
        ? Buffer.from(event.body || '', 'base64')
        : event.body || undefined
    }

    console.log('Method:', method)
    console.log('Target URL:', targetUrl)

    // Perform fetch with safe options
    const response = await fetch(targetUrl, {
      method,
      headers: proxiedHeaders,
      ...(requestBody ? { body: requestBody } : {})
    })

    const text = await response.text()
    console.log('Response status:', response.status)

    return {
      statusCode: response.status,
      headers: {
        'Content-Type': response.headers.get('content-type') || 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type'
      },
      body: text
    }
  } catch (err) {
    console.error('Unhandled error:', err)
    return {
      statusCode: 500,
      body: JSON.stringify({ error: 'Internal server error', details: String(err) })
    }
  }
}
