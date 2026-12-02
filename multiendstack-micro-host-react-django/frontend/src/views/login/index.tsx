import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '@/api';
import { reportError, reportValidation } from '@/utils/feedback';
import { admin, safeReturnPath } from '@/store/session';
import { UiButton, UiInput } from '@/ui';
export function LoginPage() {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('123456');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    document.title = '登录 | MultiEndStack';
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!username || !password) {
      setError(reportValidation('请输入账号和密码'));
      return;
    }
    setBusy(true);
    try {
      await api.login(username, password);
      setPassword('');
      await admin.refresh();
      navigate(safeReturnPath(new URLSearchParams(location.search).get('redirect')), {
        replace: true,
      });
    } catch (cause) {
      setError(reportError(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-art">
        <a className="brand" href="/login">
          <img src="/assets/logo.svg" alt="MultiEndStack" />
          <span>MultiEndStack</span>
        </a>
        <h1>
          让每个业务场景，
          <br />
          连接完整的可能。
        </h1>
        <p>从页面到数据，构建属于你的应用。</p>
        <img
          src="/assets/login-illustration.webp"
          alt="原创 MultiEndStack 层叠结构插画"
          width={960}
          height={720}
          fetchPriority="high"
          decoding="async"
        />
        <div className="login-copyright">© 2026 MultiEndStack · Apache-2.0</div>
      </section>
      <section className="login-form-region">
        <form className="login-form" onSubmit={(event) => void submit(event)}>
          <div className="brand login-mobile-brand">
            <img src="/assets/logo.svg" alt="MultiEndStack" />
            <span>MultiEndStack</span>
          </div>
          <h2>欢迎回来</h2>
          <p className="intro">登录你的工作空间，开始今天的工作。</p>
          {error && <div className="notice error" role="alert">{error}</div>}
          <label className="field">
            <span>账号</span>
            <UiInput
              value={username}
              onChange={setUsername}
              aria-label="账号"
              placeholder="请输入账号"
              autoComplete="username"
              disabled={busy}
            />
          </label>
          <label className="field">
            <span>密码</span>
            <UiInput
              value={password}
              onChange={setPassword}
              aria-label="密码"
              type="password"
              placeholder="请输入密码"
              autoComplete="current-password"
              disabled={busy}
            />
          </label>
          <div className="submit">
            <UiButton kind="primary" htmlType="submit" loading={busy} disabled={busy}>
              {busy ? '正在登录…' : '登录'}
            </UiButton>
          </div>
          <p className="login-foot">账号由系统管理员配置。如需重置密码，请联系你的管理员。</p>
        </form>
      </section>
    </main>
  );
}
