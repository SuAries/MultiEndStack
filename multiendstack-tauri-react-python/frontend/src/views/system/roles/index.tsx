import { useState, type FormEvent } from 'react';
import { api, type Role, type RoleInput } from '@/api';
import { reportError, reportSuccess, reportValidation } from '@/utils/feedback';
import { admin } from '@/store/session';
import { useResource } from '@/store/app';
import { UiButton, UiInput, UiSelect, UiTable, UiPagination, UiCheckbox, UiSwitch, type Column } from '@/ui';
import { AppIcon } from '@/components/AppIcon';
import { AppDialog } from '@/components/AppDialog';
import { RoleMenuPanel } from './RoleMenuPanel';
export function RolesPage() {
  const resource = useResource(async () => ({
    roles: await api.roles(),
    permissions: await api.permissions(),
  }));
  const { data, loading, error } = resource;
  const [editing, setEditing] = useState<number | null | undefined>();
  const [readOnly, setReadOnly] = useState(false);
  const [form, setForm] = useState<RoleInput>({ code: '', name: '', permissions: [] });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<Role | null>(null);
  const [menuRole,setMenuRole] = useState<Role|null>(null);
  const [searchForm,setSearchForm] = useState({name:'',code:'',enabled:''});
  const [applied,setApplied] = useState(searchForm);
  const [page,setPage] = useState(1);
  const filtered=(data?.roles??[]).filter(role=>role.name.includes(applied.name.trim())&&role.code.includes(applied.code.trim())&&(!applied.enabled||String(role.enabled!==false)===applied.enabled));
  function search(){setApplied({...searchForm});setPage(1);}
  function open(role?: Role) {
    setEditing(role?.id ?? null);
    setReadOnly(!!role?.builtIn || !admin.can('roles:write'));
    setForm(
      role
        ? { code: role.code, name: role.name, permissions: [...role.permissions], enabled: role.enabled !== false, remark: role.remark ?? '' }
        : { code: '', name: '', permissions: [], enabled: true, remark: '' },
    );
    setFormError('');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || readOnly || editing === undefined) return;
    setFormError('');
    if (!/^[a-z][a-z0-9_-]{1,63}$/.test(form.code) || !form.name.trim()) {
      setFormError(reportValidation('请填写有效角色标识和角色名称'));
      return;
    }
    setBusy(true);
    try {
      await api.saveRole(editing, form);
      setEditing(undefined);
      reportSuccess('角色权限已保存，现有会话将在下次请求时使用新权限');
      await resource.reload();
      await admin.refresh();
    } catch (cause) {
      setFormError(reportError(cause));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      await api.deleteRole(deleting.id);
      setDeleting(null);
      reportSuccess('角色已删除');
      await resource.reload();
    } catch (cause) {
      setFormError(reportError(cause));
    } finally {
      setBusy(false);
    }
  }
  const columns: Column<Role>[] = [
    { key: 'name', title: '角色名称' },
    { key: 'code', title: '角色标识' },
    {
      key: 'permissions',
      title: '权限范围',
      width: 300,
      render: (row) => (
        <>
          <span className="tag">{row.permissions.length} 项权限</span>
          {row.permissions.slice(0, 2).map((value) => (
            <span className="tag" key={value}>
              {value}
            </span>
          ))}
        </>
      ),
    },
    {
      key: 'enabled',title:'状态',render:row=><span className="tag">{row.enabled===false?'已停用':'已启用'}</span>,
    },
    {key:'remark',title:'备注'},
    {
      key: 'builtIn',
      title: '类型',
      render: (row) => <span className="tag">{row.builtIn ? '内置受保护' : '自定义'}</span>,
    },
    {
      key: 'actions',
      title: '操作',
      width: 250,
      render: (row) => (
        <div className="row-actions">
          <UiButton kind="text" disabled={loading || !!error} onClick={() => open(row)}>
            {row.builtIn || !admin.can('roles:write') ? '查看' : '配置权限'}
          </UiButton>
          <UiButton kind="text" disabled={loading||!!error} onClick={()=>setMenuRole(row)}>菜单权限</UiButton>
          {!row.builtIn && admin.can('roles:delete') && (
            <UiButton
              kind="text"
              className="danger-text"
              disabled={loading || !!error}
              onClick={() => {
                setDeleting(row);
                setFormError('');
              }}
            >
              删除
            </UiButton>
          )}
        </div>
      ),
    },
  ];
  return (
    <section>
      <header className="page-heading">
        <h1>角色管理</h1>
        <p>以角色组织访问范围，服务端会在每次请求时重新校验权限。</p>
      </header>
      <form className="panel filters" onSubmit={event=>{event.preventDefault();search();}}><label className="field"><span>角色名称</span><UiInput value={searchForm.name} onChange={name=>setSearchForm({...searchForm,name})} aria-label="筛选角色名称" /></label><label className="field"><span>角色标识</span><UiInput value={searchForm.code} onChange={code=>setSearchForm({...searchForm,code})} aria-label="筛选角色标识" /></label><label className="field short"><span>状态</span><UiSelect value={searchForm.enabled} onChange={enabled=>setSearchForm({...searchForm,enabled})} aria-label="筛选角色状态" options={[{label:'全部状态',value:''},{label:'已启用',value:'true'},{label:'已停用',value:'false'}]} /></label><UiButton kind="primary" htmlType="submit">搜索</UiButton><UiButton onClick={()=>{const empty={name:'',code:'',enabled:''};setSearchForm(empty);setApplied(empty);setPage(1);}}>重置</UiButton></form>
      <div className={`role-management ${menuRole?'with-permissions':''}`}><div className="panel">
        <div className="toolbar">
          {admin.can('roles:write') ? (
            <UiButton kind="primary" disabled={loading || !!error} onClick={() => open()}>
              <AppIcon name="plus" /> 新增角色
            </UiButton>
          ) : (
            <span>角色列表</span>
          )}
          <UiButton aria-label="刷新角色" disabled={loading} onClick={() => void resource.reload()}>
            <AppIcon name="refresh" />
          </UiButton>
        </div>
        {error && (
          <div className="status-line" role="status">
            加载失败{data ? '，当前显示上次数据。' : ''}{' '}
            <UiButton onClick={() => void resource.reload()}>重试</UiButton>
          </div>
        )}
        {loading && (
          <div className="status-line" role="status">
            正在加载角色…
          </div>
        )}
        {data && (
          <div className="table-scroll">
            <UiTable rows={filtered.slice((page-1)*10,page*10)} columns={columns} loading={loading} />
          </div>
        )}
        <div className="pagination">
          <UiPagination
            total={filtered.length}
            page={page}
            pageSize={10}
            pageSizes={[10]}
            disabled={loading || !!error}
            onPageChange={setPage}
            onPageSizeChange={() => {}}
          />
        </div>
      </div>{menuRole&&<RoleMenuPanel key={menuRole.id} role={menuRole} onClose={()=>setMenuRole(null)} onSaved={()=>void resource.reload()} />}</div>
      {editing !== undefined && (
        <AppDialog
          title={readOnly ? '查看角色权限' : editing === null ? '新增角色' : '配置角色权限'}
          busy={busy}
          onClose={() => setEditing(undefined)}
        >
          <form onSubmit={(event) => void save(event)}>
            <div className="modal-body">
              {formError && (
                <div className="notice error" role="alert">
                  {formError}
                </div>
              )}
              {readOnly && (
                <div className="notice info">内置角色受系统保护，或当前账号仅具有查看权限。</div>
              )}
              <div className="form-grid">
                <label className="field">
                  <span>角色名称</span>
                  <UiInput
                    value={form.name}
                    onChange={(name) => setForm({ ...form, name })}
                    aria-label="角色名称"
                    disabled={busy || readOnly}
                  />
                </label>
                <label className="field">
                  <span>角色标识</span>
                  <UiInput
                    value={form.code}
                    onChange={(code) => setForm({ ...form, code })}
                    aria-label="角色标识"
                    disabled={busy || readOnly}
                  />
                </label>
              </div>
              <div className="form-grid"><label className="field"><span>角色备注</span><UiInput value={form.remark??''} onChange={remark=>setForm({...form,remark})} aria-label="角色备注" disabled={busy||readOnly} /></label><div className="check-label"><UiSwitch checked={form.enabled!==false} onChange={enabled=>setForm({...form,enabled})} disabled={busy||readOnly} aria-label="启用角色" />启用角色</div></div>
              <div className="permission-groups">
                {[...new Set(data?.permissions.map((item) => item.module) ?? [])].map((group) => (
                  <section key={group} className="permission-group">
                    <h3>{group}</h3>
                    <div className="checkboxes">
                      {data?.permissions
                        .filter((item) => item.module === group)
                        .map((permission) => (
                          <UiCheckbox
                            key={permission.code}
                            value={permission.code}
                            values={form.permissions}
                            disabled={busy || readOnly || !admin.can(permission.code)}
                            onChange={(_, values) => setForm({ ...form, permissions: values ?? [] })}
                          >
                            {permission.name}
                          </UiCheckbox>
                        ))}
                    </div>
                  </section>
                ))}
              </div>
            </div>
            <footer className="modal-foot">
              <UiButton disabled={busy} onClick={() => setEditing(undefined)}>
                {readOnly ? '关闭' : '取消'}
              </UiButton>
              {!readOnly && (
                <UiButton kind="primary" htmlType="submit" disabled={busy} loading={busy}>
                  保存权限
                </UiButton>
              )}
            </footer>
          </form>
        </AppDialog>
      )}
      {deleting && (
        <AppDialog title="删除角色" busy={busy} onClose={() => setDeleting(null)}>
          <div className="modal-body">
            {formError && (
              <div className="notice error" role="alert">
                {formError}
              </div>
            )}
<p>确认删除「{deleting.name}」？已分配的角色需要先解除关联。</p>
          </div>
          <footer className="modal-foot">
            <UiButton disabled={busy} onClick={() => setDeleting(null)}>
              取消
            </UiButton>
            <UiButton kind="danger" disabled={busy} loading={busy} onClick={() => void remove()}>
              确认删除
            </UiButton>
          </footer>
        </AppDialog>
      )}
    </section>
  );
}
