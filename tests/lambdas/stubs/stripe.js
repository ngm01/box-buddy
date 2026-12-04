// Stand-in for the `stripe` package. Tests set the functions on `stripeStub`.
export const stripeStub = {
  keys: [],
  constructEvent: () => {
    throw new Error('constructEvent not stubbed')
  },
  createSession: async () => {
    throw new Error('createSession not stubbed')
  },
}

export default class Stripe {
  constructor(key) {
    stripeStub.keys.push(key)
    this.webhooks = { constructEvent: (...args) => stripeStub.constructEvent(...args) }
    this.checkout = { sessions: { create: (...args) => stripeStub.createSession(...args) } }
  }
}
