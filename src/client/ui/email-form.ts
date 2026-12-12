import { EMAIL_RESEND_SECONDS } from '../../shared/account';
import { emailLogin } from '../account';
import { buttonEl, el, inputEl } from './dom';

export function emailForm(setBusy: (busy: boolean) => void, signedIn: () => Promise<void>) {
  const form = el('arrival-email') as HTMLFormElement;
  const email = inputEl('login-email');
  const code = inputEl('login-code');
  const label = el('login-label') as HTMLLabelElement;
  const submit = buttonEl('email-submit');
  const resend = buttonEl('email-resend');
  const status = el('email-status');
  const hint = el('email-hint');
  let timer: number | undefined;

  function edit() {
    clearInterval(timer);
    email.hidden = email.disabled = false;
    code.hidden = code.disabled = el('email-options').hidden = true;
    status.textContent = code.value = '';
    label.htmlFor = email.id;
    label.textContent = '이메일';
    hint.textContent = '처음 인증하면 Decko Party 계정이 만들어져요.';
    submit.textContent = '인증번호 받기';
  }

  function sent() {
    email.hidden = email.disabled = true;
    code.hidden = code.disabled = el('email-options').hidden = false;
    code.value = '';
    label.htmlFor = code.id;
    label.textContent = '인증번호';
    hint.textContent = `${email.value}로 보낸 인증번호를 10분 안에 입력해 주세요.`;
    submit.textContent = '로그인';
    const until = Date.now() + EMAIL_RESEND_SECONDS * 1000;
    const tick = () => {
      const seconds = Math.ceil((until - Date.now()) / 1000);
      resend.disabled = seconds > 0;
      resend.textContent = seconds > 0 ? `다시 받기 (${seconds}초)` : '다시 받기';
      if (seconds <= 0) clearInterval(timer);
    };
    clearInterval(timer);
    timer = window.setInterval(tick, 1000);
    tick();
    code.focus();
  }

  async function proceed(send: boolean) {
    if (submit.disabled || form.hidden) return;
    status.textContent = send ? '인증 메일을 보내고 있어요.' : '확인하고 있어요.';
    setBusy(true);
    try {
      const error = await emailLogin(send ? { email: email.value } : { code: code.value });
      if (error) {
        status.textContent = error;
        return;
      }
      status.textContent = '';
      if (send) {
        setBusy(false);
        sent();
      } else await signedIn();
    } catch {
      status.textContent = '연결을 확인하고 다시 시도해 주세요.';
    } finally {
      setBusy(false);
      if (status.textContent) {
        const input = code.hidden ? email : code;
        input.focus();
        input.select();
        status.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    void proceed(!!code.hidden);
  };
  buttonEl('email-change').onclick = () => {
    edit();
    email.focus();
    email.select();
  };
  resend.onclick = () => void proceed(true);
  code.oninput = () => {
    code.value = code.value.replace(/\D/g, '');
  };
  return {
    reset() {
      form.reset();
      edit();
    },
  };
}
