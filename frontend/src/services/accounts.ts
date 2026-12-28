const client = 'uc8aksio5b99hd6gt3vt5t54n'
const errors: Record<string,string> = {
  UsernameExistsException: '帳號已被使用。若是你的帳號，請返回登入以繼續驗證。',
  InvalidPasswordException: '密碼不符合要求，請包含英文大小寫、數字與符號。',
  InvalidParameterException: '請檢查輸入內容。重設密碼需要已驗證的信箱。',
  CodeMismatchException: '驗證碼不正確，請再試一次。',
  ExpiredCodeException: '驗證碼已過期，請重新寄送。',
  LimitExceededException: '已達寄送或嘗試上限，請稍後再試。',
  TooManyRequestsException: '操作太頻繁，請稍後再試。',
  CodeDeliveryFailureException: '驗證信寄送失敗，請檢查信箱地址或稍後重寄。',
  NotAuthorizedException: '無法完成操作，請確認帳號狀態或重新登入。',
  UserNotFoundException: '無法完成操作，請核對帳號。'
}
export async function account(op: 'SignUp'|'ConfirmSignUp'|'ResendConfirmationCode'|'ForgotPassword'|'ConfirmForgotPassword'|'ChangePassword', fields: Record<string,unknown>) {
  const res = await fetch('https://cognito-idp.us-east-1.amazonaws.com/', {
    method:'POST', headers:{'Content-Type':'application/x-amz-json-1.1','X-Amz-Target':'AWSCognitoIdentityProviderService.'+op},
    body:JSON.stringify(op==='ChangePassword' ? fields : {ClientId:client,...fields})
  })
  const data = await res.json()
  if (!res.ok) throw new Error(errors[data.__type?.split('#').pop()] || '無法完成操作，請稍後再試。')
  return data
}
export const passwordHint = '至少 8 碼，包含英文大小寫、數字與符號。'
export function passwordScore(p:string) {
  return [p.length>=8,/[A-Z]/.test(p),/[a-z]/.test(p),/[0-9]/.test(p),/[^A-Za-z0-9\s]/.test(p)].filter(Boolean).length
}
