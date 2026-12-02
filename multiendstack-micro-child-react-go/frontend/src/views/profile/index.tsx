import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api';
import { reportError, reportSuccess, reportValidation } from '@/utils/feedback';
import { admin, validatePassword } from '@/store/session';
import { useAdmin } from '@/store/app';
import { UiButton, UiInput, UiTag, UiAlert } from '@/ui';
export function ProfilePage() {
  const state = useAdmin();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(state.user?.displayName ?? '');
  const [email, setEmail] = useState(state.user?.email ?? '');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function profile(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.profile(displayName, email);
      await admin.refresh();
      reportSuccess('个人资料已保存');
    } catch (cause) {
      setError(reportError(cause));
    } finally {
      setBusy(false);
    }
  }
  async function password(event: FormEvent) {
    event.preventDefault();
    if (!validatePassword(newPassword)) {
      setError(reportValidation('新密码至少 6 个字符，UTF-8 编码最多 72 字节'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.password(oldPassword, newPassword);
      setOldPassword('');
      setNewPassword('');
      admin.clear();
      navigate('/login', { replace: true });
    } catch (cause) {
      setError(reportError(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <header className="page-heading">
        <h1>个人资料</h1>
        <p>管理你的联系信息与登录密码。</p>
      </header>
      {error && <UiAlert type="error">{error}</UiAlert>}
      <div className="profile-grid">
        <form className="panel" onSubmit={(event) => void profile(event)}>
          <h2>基本信息</h2>
          <label className="field">
            <span>账号</span>
            <UiInput
              value={state.user?.username ?? ''}
              onChange={() => {}}
              aria-label="当前账号"
              disabled
            />
          </label>
          <label className="field">
            <span>姓名</span>
            <UiInput
              value={displayName}
              onChange={setDisplayName}
              aria-label="个人姓名"
              disabled={busy}
            />
          </label>
          <label className="field">
            <span>邮箱</span>
            <UiInput
              value={email}
              onChange={setEmail}
              aria-label="个人邮箱"
              type="email"
              disabled={busy}
            />
          </label>
          <div className="field">
            <span>当前角色</span>
            <div>
              {state.user?.roles.map((role) => (
                <UiTag key={role}>{role}</UiTag>
              ))}
            </div>
          </div>
          <UiButton kind="primary" htmlType="submit" loading={busy} disabled={busy}>
            保存资料
          </UiButton>
        </form>
        <form className="panel" onSubmit={(event) => void password(event)}>
          <h2>修改密码</h2>
          <label className="field">
            <span>当前密码</span>
            <UiInput
              value={oldPassword}
              onChange={setOldPassword}
              aria-label="当前密码"
              type="password"
              autoComplete="current-password"
              disabled={busy}
            />
          </label>
          <label className="field">
            <span>新密码</span>
            <UiInput
              value={newPassword}
              onChange={setNewPassword}
              aria-label="新密码"
              type="password"
              autoComplete="new-password"
              disabled={busy}
            />
          </label>
          <p className="field-hint" style={{ marginBottom: 20 }}>
            修改密码后，所有旧会话失效，需要重新登录。
          </p>
          <UiButton kind="primary" htmlType="submit" loading={busy} disabled={busy}>
            更新密码
          </UiButton>
        </form>
      </div>
    </section>
  );
}
