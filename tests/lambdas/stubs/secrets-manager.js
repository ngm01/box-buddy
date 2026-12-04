// Stand-in for `@aws-sdk/client-secrets-manager`. Tests set `value` (the
// SecretString) or `error`.
export const secretsStub = { value: '{}', error: null, calls: 0 }

export class GetSecretValueCommand {
  constructor(input) {
    this.input = input
  }
}

export class SecretsManagerClient {
  async send() {
    secretsStub.calls++
    if (secretsStub.error) throw secretsStub.error
    return { SecretString: secretsStub.value }
  }
}
