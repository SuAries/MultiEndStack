import { useState, type FormEvent } from 'react';
import { api, type Menu, type MenuInput } from '@/api';
import { reportError, reportSuccess, reportValidation } from '@/utils/feedback';
import { admin } from '@/store/session';
import { useResource } from '@/store/app';
import { UiButton, UiInput, UiSelect, UiTable, UiCheckbox, type Column } from '@/ui';
import { AppIcon } from '@/components/AppIcon';
import { AppDialog } from '@/components/AppDialog';
import { MenuOptions } from './MenuOptions';
import { filteredPermissionNodes, permissionNodes } from '@/utils/permission-tree';
const empty = (): MenuInput => ({
  parentId: null,
  path: '',
  title: '',
  icon: 'file',
  permission: null,
  sortOrder: 60,
  visible: true,
  pageKey: 'generic',
  type: 'page',
  meta: {},
});
const basePageOptions = [
  { label: '工作台', value: 'dashboard' },
  { label: '用户管理', value: 'users' },
  { label: '角色管理', value: 'roles' },
  { label: '部门管理', value: 'departments' },
  { label: '路由菜单', value: 'menus' },
  { label: '页面设置', value: 'settings' },
  { label: '个人资料', value: 'profile' },
  { label: 'AI 接口设置', value: 'ai-settings' },
  { label: 'AI 对话', value: 'ai-chat' },
  { label: 'AI Studio', value: 'ai-studio' },
  { label: '插件管理', value: 'plugins' },
  { label: 'Webhook', value: 'webhooks' },
  { label: '消息通道', value: 'message-channels' },
  { label: '自定义页面入口', value: 'generic' },
];
const iconOptions = [
  'home',
  'users',
  'shield',
  'layers',
  'monitor',
  'settings',
  'file',
  'chart',
  'folder',
  'chat',
].map((value) => ({ label: value, value }));
export function MenusPage() {
  const pageOptions = admin.can('database:manage')
    ? [...basePageOptions, { label: '数据库配置', value: 'database-settings' }]
    : basePageOptions;
  const resource = useResource(async () => ({
    menus: await api.allMenus(),
    permissions: await api.permissionOptions(),
  }));
  const { data, loading, error } = resource;
  const [editing, setEditing] = useState<number | null | undefined>();
  const [form, setForm] = useState<MenuInput>(empty);
  const [parent, setParent] = useState('');
  const [permission, setPermission] = useState('');
  const [order, setOrder] = useState('60');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<Menu | null>(null);
  const [query,setQuery] = useState(''),[applied,setApplied] = useState(''),[expanded,setExpanded] = useState(true);
  const tree=permissionNodes(data?.menus??[]);
  const rows=filteredPermissionNodes(tree,applied,expanded).map(node=>({...node.menu,depth:node.depth}));
  const excluded=new Set([editing,...(tree.find(node=>node.menu.id===editing)?.descendants??[])]);
  const parents=(data?.menus??[]).filter(menu=>!excluded.has(menu.id)&&(!menu.type||['directory','page'].includes(menu.type)));
  function open(menu?: Menu, parentId?: number) {
    setEditing(menu?.id ?? null);
    setForm(
      menu
        ? {
            parentId: menu.parentId,
            path: menu.path,
            title: menu.title,
            icon: menu.icon,
            permission: menu.permission,
            sortOrder: menu.sortOrder,
            visible: menu.visible,
            pageKey: menu.pageKey,
            type: menu.type ?? 'page',
            meta: { ...menu.meta },
          }
        : { ...empty(), parentId: parentId ?? null },
    );
    setParent((menu?.parentId ?? parentId) ? String(menu?.parentId ?? parentId) : '');
    setPermission(menu?.permission ?? '');
    setOrder(String(menu?.sortOrder ?? 60));
    setFormError('');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || editing === undefined) return;
    setFormError('');
    if (
      !/^\/(?:[a-zA-Z0-9_-]+\/?)*$/.test(form.path) ||
      !form.title.trim() ||
      !/^\d{1,5}$/.test(order)
    ) {
      setFormError(reportValidation('请填写有效标题、以 / 开头的路由路径和排序数字'));
      return;
    }
    setBusy(true);
    try {
      await api.saveMenu(editing, {
        ...form,
        parentId: parent ? Number(parent) : null,
        permission: permission || null,
        sortOrder: Number(order),
      });
      setEditing(undefined);
      reportSuccess('菜单已保存，导航和路由配置已同步');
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
      await api.deleteMenu(deleting.id);
      setDeleting(null);
      reportSuccess('菜单已删除');
      await resource.reload();
      await admin.refresh();
    } catch (cause) {
      setFormError(reportError(cause));
    } finally {
      setBusy(false);
    }
  }
  const columns: Column<Menu>[] = [
    {
      key: 'title',
      title: '菜单名称',
      width: 170,
      render: (row) => (
        <span style={{ paddingLeft: (tree.find(node=>node.menu.id===row.id)?.depth??0)*20 }}>
          <AppIcon name={row.icon} /> {row.title}
        </span>
      ),
    },
    { key:'type',title:'菜单类型',render:row=>({directory:'目录',page:'页面',iframe:'内嵌页',external:'外链',button:'按钮'})[row.type??'page'] },
    { key:'sortOrder',title:'排序' },
    { key: 'path', title: '路由路径', width: 200 },
    { key: 'pageKey', title: '页面组件' },
    {
      key: 'permission',
      title: '访问权限',
      width: 170,
      render: (row) => (
        <span className="tag" title={row.permission || undefined}>
          {row.permission
            ? data?.permissions.find((item) => item.code === row.permission)?.name ?? row.permission
            : '已登录用户'}
        </span>
      ),
    },
    {
      key: 'visible',
      title: '导航显示',
      render: (row) => (
        <span className={`status ${row.visible ? '' : 'disabled'}`}>
          {row.visible ? '显示' : '隐藏'}
        </span>
      ),
    },
    {
      key: 'actions',
      title: '操作',
      width: 230,
      render: (row) => (
        <div className="row-actions">
          {admin.can('menus:write') && (
            <UiButton kind="text" disabled={loading || !!error} onClick={() => open(row)}>
              编辑
            </UiButton>
          )}
          {admin.can('menus:write')&&(!row.type||['directory','page'].includes(row.type))&&<UiButton kind="text" disabled={loading||!!error} onClick={()=>open(undefined,row.id)}>新增子级</UiButton>}
          {admin.can('menus:delete') && (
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
        <h1>菜单管理</h1>
        <p>统一配置导航、页面入口和访问权限，页面组件来自本地注册表。</p>
      </header>
      <form className="panel filters" onSubmit={event=>{event.preventDefault();setApplied(query);}}><label className="field"><span>菜单名称</span><UiInput value={query} onChange={setQuery} aria-label="筛选菜单名称" placeholder="搜索名称、路由或权限" /></label><UiButton kind="primary" htmlType="submit">搜索</UiButton><UiButton onClick={()=>{setQuery('');setApplied('');}}>重置</UiButton></form>
      <div className="panel menu-table-panel">
        <div className="toolbar">
          {admin.can('menus:write') ? (
            <UiButton kind="primary" disabled={loading || !!error} onClick={() => open()}>
              <AppIcon name="plus" /> 新增菜单
            </UiButton>
          ) : (
            <span>菜单列表</span>
          )}
          <UiButton onClick={()=>setExpanded(!expanded)}>{expanded?'收起目录':'展开全部'}</UiButton>
          <UiButton aria-label="刷新菜单" disabled={loading} onClick={() => void resource.reload()}>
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
            正在加载菜单…
          </div>
        )}
        {data && (
          <div className="table-scroll">
            <UiTable rows={rows} columns={columns} loading={loading} />
          </div>
        )}
        <div className="pagination">共 {data?.menus.length ?? 0} 个菜单入口</div>
      </div>
      {editing !== undefined && (
        <AppDialog
          className="menu-dialog"
          title={editing === null ? '新增菜单' : '编辑菜单'}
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
              <div className="form-grid">
                <label className="field">
                  <span>菜单标题</span>
                  <UiInput
                    value={form.title}
                    onChange={(title) => setForm({ ...form, title })}
                    aria-label="菜单标题"
                    disabled={busy}
                  />
                </label>
                <label className="field">
                  <span>父级菜单</span>
                  <UiSelect
                    value={parent}
                    onChange={setParent}
                    aria-label="父级菜单"
                    disabled={busy}
                    options={[
                      { label: '顶级菜单', value: '' },
                      ...parents
                        .filter((item) => item.id !== editing)
                        .map((item) => ({ label: item.title, value: String(item.id) })),
                    ]}
                  />
                </label>
                <label className="field wide">
                  <span>路由路径</span>
                  <UiInput
                    value={form.path}
                    onChange={(path) => setForm({ ...form, path })}
                    aria-label="路由路径"
                    placeholder="例如 /reports"
                    disabled={busy}
                  />
                </label>
                <label className="field">
                  <span>页面组件</span>
                  <UiSelect
                    value={form.pageKey}
                    onChange={(pageKey) => setForm({ ...form, pageKey })}
                    aria-label="页面组件"
                    options={pageOptions}
                    disabled={busy}
                  />
                </label>
                <label className="field">
                  <span>导航图标</span>
                  <UiSelect
                    value={form.icon}
                    onChange={(icon) => setForm({ ...form, icon })}
                    aria-label="导航图标"
                    options={iconOptions}
                    disabled={busy}
                  />
                </label>
                <label className="field wide">
                  <span>访问权限</span>
                  <UiSelect
                    value={permission}
                    onChange={setPermission}
                    aria-label="菜单访问权限"
                    disabled={busy}
                    options={[
                      { label: '已登录用户', value: '' },
                      ...(data?.permissions.map((item) => ({
                        label: item.name + ' · ' + item.code,
                        value: item.code,
                      })) ?? []),
                    ]}
                  />
                </label>
                <label className="field">
                  <span>显示顺序</span>
                  <UiInput
                    value={order}
                    onChange={setOrder}
                    aria-label="显示顺序"
                    disabled={busy}
                  />
                </label>
                <UiCheckbox
                  checked={form.visible}
                  disabled={busy}
                  onChange={(checked) => setForm({ ...form, visible: checked })}
                >
                  显示在导航中
                </UiCheckbox>
              </div>
              <p className="field-hint">
                隐藏导航仍保留路由权限。前端菜单配置不会改变后端接口的权限要求。
              </p>
              <MenuOptions value={form} permissions={data?.permissions??[]} disabled={busy} onChange={setForm} />
            </div>
            <footer className="modal-foot">
              <UiButton disabled={busy} onClick={() => setEditing(undefined)}>
                取消
              </UiButton>
              <UiButton kind="primary" htmlType="submit" disabled={busy} loading={busy}>
                保存菜单
              </UiButton>
            </footer>
          </form>
        </AppDialog>
      )}
      {deleting && (
        <AppDialog title="删除菜单" busy={busy} onClose={() => setDeleting(null)}>
          <div className="modal-body">
            {formError && (
              <div className="notice error" role="alert">
                {formError}
              </div>
            )}
            <p>确认删除「{deleting.title}」？如有子菜单，请先移除子菜单。</p>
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
