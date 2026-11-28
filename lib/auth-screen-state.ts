type AuthSubmissionInput = {
  displayName: string
  email: string
  password: string
}

export function buildAuthSubmissionInput({
  displayName,
  email,
  password,
}: AuthSubmissionInput) {
  return {
    displayName: displayName.trim(),
    email: email.trim(),
    password,
  }
}

export function resolveAuthSuccessRoute() {
  return '/home'
}
