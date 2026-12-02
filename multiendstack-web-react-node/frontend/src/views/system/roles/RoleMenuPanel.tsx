import { useEffect, useState } from 'react';
import { api, type Role } from '@/api';
import { reportError, reportSuccess } from '@/utils/feedback';
import { admin } from '@/store/session';
import { filteredPermissionNodes, permissionNodes, permissionsAfterMenuChange, toggleMenuSelection } from '@/utils/permission-tree';
import { useResource } from '@/store/app';
import { UiButton, UiInput, UiCheckbox, UiAlert, UiEmpty } from '@/ui';
import { AppIcon } from '@/components/AppIcon';

export function RoleMenuPanel({
  role,
  onClose,
  onSaved,
}: {
  role: Role;
  onClose: () => void;
  onSaved: () => void;
}) {
  const resource = useResource(async () => ({
    assignment: await api.roleMenus(role.id),
    permissions: await api.permissions(),
  }));
  const { data, loading, error } = resource;
  const [ids, setIds] = useState<number[]>([]);
  const [permissions, setPermissions] = useState(role.permissions);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(true);
  const [linked, setLinked] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const readOnly = role.builtIn || !admin.can('roles:write');
  useEffect(() => {
    if (data) {
      setIds(data.assignment.menuIds);
      setPermissions(role.permissions);
    }
  }, [data, role.permissions]);
  const menus = data?.assignment.menus ?? [];
  const nodes = filteredPermissionNodes(permissionNodes(menus), query, expanded);
  function select(id: number, checked: boolean) {
    const chosen = toggleMenuSelection(menus, ids, id, checked, linked);
    setIds(chosen);
    setPermissions(permissionsAfterMenuChange(menus, ids, chosen, permissions, admin.can));
  }
  async function save() {
    if (busy || readOnly || loading || error) return;
    setBusy(true);
    setFormError('');
    try {
      await api.saveRoleMenus(role.id, ids, permissions);
      reportSuccess('菜单和按钮权限已保存');
      await admin.refresh();
      onSaved();
    } catch (cause) {
      setFormError(reportError(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <aside className="panel role-menu-panel" aria-label="菜单权限配置">
      <header className="toolbar">
        <h2>{role.name} · 菜单权限</h2>
        <UiButton kind="text" className="icon-button" aria-label="关闭菜单权限" disabled={busy} onClick={onClose}>
          <AppIcon name="close" />
        </UiButton>
      </header>
      <div className="role-menu-body">
        {formError && <UiAlert type="error">{formError}</UiAlert>}
        <p className="field-hint">菜单决定页面入口，接口权限决定可执行操作。保存后服务端立即使用新授权。</p>
        {readOnly && <UiAlert type="info">内置角色受保护，或当前账号仅可查看。</UiAlert>}
        {loading && (
          <div role="status" className="status-line">
            正在加载菜单权限…
          </div>
        )}
        {error && (
          <div className="status-line" role="status">
            加载失败 <UiButton onClick={() => void resource.reload()}>重试</UiButton>
          </div>
        )}

        {data && (
          <>
            <UiInput value={query} onChange={setQuery} aria-label="搜索权限菜单" placeholder="搜索菜单、路径或权限标识" />
            <div className="tree-controls">
              <UiCheckbox
                checked={ids.length === menus.length && ids.length > 0}
                disabled={readOnly || busy || loading || !!error}
                onChange={(checked) => {
                  const selected = checked ? menus.map((menu) => menu.id) : [];
                  setIds(selected);
                  setPermissions(permissionsAfterMenuChange(menus, ids, selected, permissions, admin.can));
                }}
              >
                全选
              </UiCheckbox>
              <UiCheckbox checked={expanded} onChange={(checked) => setExpanded(checked)}>
                展开全部
              </UiCheckbox>
              <UiCheckbox checked={linked} onChange={(checked) => setLinked(checked)}>
                父子联动
              </UiCheckbox>
            </div>
            <div className="permission-tree">
              {nodes.map((node) => (
                <label key={node.menu.id} className="permission-tree-row" style={{ paddingLeft: 10 + node.depth * 20 }}>
                  <UiCheckbox
                    checked={ids.includes(node.menu.id)}
                    disabled={readOnly || busy || loading || !!error}
                    onChange={(checked) => select(node.menu.id, checked)}
                  >
                    <AppIcon name={node.menu.icon} />
                    <span>
                      {node.menu.title}
                      <small>{node.menu.type === 'button' ? node.menu.meta?.authCode : node.menu.path}</small>
                    </span>
                  </UiCheckbox>
                </label>
              ))}
              {!nodes.length && <UiEmpty description="没有匹配的菜单" />}
            </div>
            <div className="permission-groups">
              {[...new Set(data.permissions.map((item) => item.module))].map((group) => (
                <section key={group} className="permission-group">
                  <h3>{group} · 接口与按钮</h3>
                  <div className="checkboxes">
                    {data.permissions
                      .filter((item) => item.module === group)
                      .map((permission) => (
                        <UiCheckbox
                          key={permission.code}
                          value={permission.code}
                          values={permissions}
                          disabled={readOnly || busy || loading || !!error || !admin.can(permission.code)}
                          onChange={(_, values) => setPermissions(values ?? [])}
                        >
                          {permission.name}
                        </UiCheckbox>
                      ))}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
      <footer className="modal-foot">
        <UiButton disabled={busy} onClick={onClose}>
          关闭
        </UiButton>
        {!readOnly && (
          <UiButton kind="primary" disabled={busy || loading || !!error || !data} loading={busy} onClick={() => void save()}>
            保存菜单权限
          </UiButton>
        )}
      </footer>
    </aside>
  );
}