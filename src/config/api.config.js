// Base URL of the Box Buddy API (API Gateway → Lambdas).
export const API_BASE = (process.env.API_BASE || 'https://api.boxbuddy.io').replace(/\/$/, '')
