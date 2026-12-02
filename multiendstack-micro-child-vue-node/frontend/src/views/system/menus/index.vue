<script setup lang="ts">
import { computed, ref } from 'vue';
import { api, type Menu, type MenuInput } from '@/api';
import { reportError, reportSuccess, reportValidation } from '@/utils/feedback';
import { admin } from '@/store/session';
import { useResource } from '@/store/app';
import { UiButton, UiInput, UiSelect, UiTable, UiCheckbox } from '@/ui';
import AppIcon from '@/components/AppIcon.vue';
import AppDialog from '@/components/AppDialog.vue';
import MenuOptions from './MenuOptions.vue';
import { filteredPermissionNodes, permissionNodes } from '@/utils/permission-tree';
const resource = useResource(async () => ({
  menus: await api.allMenus(),
  permissions: await api.permissionOptions(),
}));
const { data, loading, error } = resource;
const editing = ref<number | null | undefined>();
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
const form = ref<MenuInput>(empty());
const parent = ref('');
const permission = ref('');
const order = ref('60');
const busy = ref(false);
const formError = ref('');
const deleting = ref<Menu | null>(null);
const query = ref('');
const applied = ref('');
const expanded = ref(true);
const tree = computed(() => permissionNodes(data.value?.menus ?? []));
const rows = computed(() => filteredPermissionNodes(tree.value,applied.value,expanded.value).map(node=>({...node.menu,depth:node.depth})));
const parents = computed(() => { const invalid = new Set([editing.value,...(tree.value.find(node=>node.menu.id===editing.value)?.descendants??[])]); return (data.value?.menus??[]).filter(menu=>!invalid.has(menu.id)&&(!menu.type||['directory','page'].includes(menu.type))); });
const typeLabels: Record<string,string> = { directory: '目录', page: '页面', iframe: '内嵌页', external: '外链', button: '按钮' };
const permissionLabel = (code?: string | null) =>
  code
    ? data.value?.permissions.find((item) => item.code === code)?.name ?? code
    : '已登录用户';
const columns = [
  { key: 'title', title: '菜单名称', width: 170 },
  { key: 'type', title: '菜单类型' },
  { key: 'sortOrder', title: '排序' },
  { key: 'path', title: '路由路径', width: 200 },
  { key: 'pageKey', title: '页面组件' },
  { key: 'permission', title: '访问权限', width: 160 },
  { key: 'visible', title: '导航显示' },
  { key: 'actions', title: '操作', width: 230 },
];
const pageOptions = [
  { label: '工作台', value: 'dashboard' },
  { label: '用户管理', value: 'users' },
  { label: '角色管理', value: 'roles' },
  { label: '部门管理', value: 'departments' },
  ...(admin.can('database:manage') ? [{ label: '数据库配置', value: 'database-settings' }] : []),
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
function open(menu?: Menu, parentId?: number) {
  editing.value = menu?.id ?? null;
  form.value = menu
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
    : { ...empty(), parentId: parentId ?? null };
  parent.value = (menu?.parentId ?? parentId) ? String(menu?.parentId ?? parentId) : '';
  permission.value = menu?.permission ?? '';
  order.value = String(menu?.sortOrder ?? 60);
  formError.value = '';
}
async function save() {
  if (busy.value || editing.value === undefined) return;
  formError.value = '';
  if (
    !/^\/(?:[a-zA-Z0-9_-]+\/?)*$/.test(form.value.path) ||
    !form.value.title.trim() ||
    !/^\d{1,5}$/.test(order.value)
  ) {
    formError.value = reportValidation('请填写有效标题、以 / 开头的路由路径和排序数字');
    return;
  }
  busy.value = true;
  try {
    await api.saveMenu(editing.value, {
      ...form.value,
      parentId: parent.value ? Number(parent.value) : null,
      permission: permission.value || null,
      sortOrder: Number(order.value),
    });
    editing.value = undefined;
    reportSuccess('菜单已保存，导航和路由配置已同步');
    await resource.reload();
    await admin.refresh();
  } catch (cause) {
    formError.value = reportError(cause);
  } finally {
    busy.value = false;
  }
}
async function remove() {
  if (!deleting.value || busy.value) return;
  busy.value = true;
  try {
    await api.deleteMenu(deleting.value.id);
    deleting.value = null;
    reportSuccess('菜单已删除');
    await resource.reload();
    await admin.refresh();
  } catch (cause) {
    formError.value = reportError(cause);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section>
    <header class="page-heading">
      <h1>菜单管理</h1>
      <p>统一配置导航、页面入口和访问权限，页面组件来自本地注册表。</p>
    </header>
    <form class="panel filters" @submit.prevent="applied = query"><label class="field"><span>菜单名称</span><UiInput v-model="query" aria-label="筛选菜单名称" placeholder="搜索名称、路由或权限" /></label><UiButton kind="primary" html-type="submit">搜索</UiButton><UiButton @click="query = ''; applied = ''">重置</UiButton></form>
    <div class="panel menu-table-panel">
      <div class="toolbar">
        <UiButton
          v-if="admin.can('menus:write')"
          kind="primary"
          :disabled="loading || !!error"
          @click="open()"
          ><AppIcon name="plus" /> 新增菜单</UiButton
        ><span v-else>菜单列表</span><UiButton @click="expanded = !expanded">{{ expanded ? '收起目录' : '展开全部' }}</UiButton><UiButton aria-label="刷新菜单" :disabled="loading" @click="resource.reload"
          ><AppIcon name="refresh"
        /></UiButton>
      </div>
      <div v-if="error" class="status-line" role="status">加载失败{{ data ? '，当前显示上次数据。' : '' }} <UiButton @click="resource.reload">重试</UiButton></div>
      <div v-if="loading" class="status-line" role="status">正在加载菜单…</div>
      <div v-if="data" class="table-scroll">
        <UiTable :rows="rows" :columns="columns" :loading="loading"
          ><template #title="{ row }"
            ><span :style="{ paddingLeft: row.parentId ? '16px' : '0' }"
              ><AppIcon :name="row.icon" /> {{ row.title }}</span
            ></template
          ><template #permission="{ row }"
            ><span class="tag" :title="row.permission || undefined">{{ permissionLabel(row.permission) }}</span></template
          ><template #type="{ row }">{{ typeLabels[row.type ?? 'page'] }}</template><template #visible="{ row }"
            ><span class="status" :class="{ disabled: !row.visible }">{{
              row.visible ? '显示' : '隐藏'
            }}</span></template
          ><template #actions="{ row }"
            ><div class="row-actions">
              <UiButton
                v-if="admin.can('menus:write')"
                kind="text"
                :disabled="loading || !!error"
                @click="open(row)"
                >编辑</UiButton><UiButton v-if="admin.can('menus:write') && (!row.type || ['directory','page'].includes(row.type))" kind="text" :disabled="loading || !!error" @click="open(undefined,row.id)">新增子级</UiButton
              ><UiButton
                v-if="admin.can('menus:delete')"
                kind="text"
                class="danger-text"
                :disabled="loading || !!error"
                @click="
                  deleting = row;
                  formError = '';
                "
                >删除</UiButton
              >
            </div></template
          ></UiTable
        >
      </div>
      <div class="pagination">共 {{ data?.menus.length ?? 0 }} 个菜单入口</div>
    </div>
    <AppDialog
      v-if="editing !== undefined"
      class="menu-dialog"
      :title="editing === null ? '新增菜单' : '编辑菜单'"
      :busy="busy"
      @close="editing = undefined"
      ><form @submit.prevent="save">
        <div class="modal-body">
<div class="form-grid">
            <label class="field"
              ><span>菜单标题</span
              ><UiInput v-model="form.title" aria-label="菜单标题" :disabled="busy" /></label
            ><label class="field"
              ><span>父级菜单</span
              ><UiSelect
                v-model="parent"
                aria-label="父级菜单"
                :options="[
                  { label: '顶级菜单', value: '' },
                  ...parents.map((item) => ({ label: item.title, value: String(item.id) })),
                ]"
                :disabled="busy" /></label
            ><label class="field wide"
              ><span>路由路径</span
              ><UiInput
                v-model="form.path"
                aria-label="路由路径"
                placeholder="例如 /reports"
                :disabled="busy" /></label
            ><label class="field"
              ><span>页面组件</span
              ><UiSelect
                v-model="form.pageKey"
                aria-label="页面组件"
                :options="pageOptions"
                :disabled="busy" /></label
            ><label class="field"
              ><span>导航图标</span
              ><UiSelect
                v-model="form.icon"
                aria-label="导航图标"
                :options="iconOptions"
                :disabled="busy" /></label
            ><label class="field wide"
              ><span>访问权限</span
              ><UiSelect
                v-model="permission"
                aria-label="菜单访问权限"
                :options="[
                  { label: '已登录用户', value: '' },
                  ...(data?.permissions.map((item) => ({
                    label: item.name + ' · ' + item.code,
                    value: item.code,
                  })) ?? []),
                ]"
                :disabled="busy" /></label
            ><label class="field"
              ><span>显示顺序</span
              ><UiInput v-model="order" aria-label="显示顺序" :disabled="busy" /></label
            ><label class="check-label"
              ><UiCheckbox v-model="form.visible" :disabled="busy">显示在导航中</UiCheckbox></label
            >
          </div>
          <p class="field-hint">隐藏导航仍保留路由权限。前端菜单配置不会改变后端接口的权限要求。</p>
          <MenuOptions v-model="form" :permissions="data?.permissions ?? []" :disabled="busy" />
          <div v-if="formError" class="notice error" role="alert">{{ formError }}</div>
        </div>
        <footer class="modal-foot">
          <UiButton :disabled="busy" @click="editing = undefined">取消</UiButton
          ><UiButton kind="primary" html-type="submit" :disabled="busy" :loading="busy"
            >保存菜单</UiButton
          >
        </footer>
      </form></AppDialog
    ><AppDialog v-if="deleting" title="删除菜单" :busy="busy" @close="deleting = null"
      ><div class="modal-body">
<p>确认删除「{{ deleting.title }}」？如有子菜单，请先移除子菜单。</p>
        <div v-if="formError" class="notice error" role="alert">{{ formError }}</div>
      </div>
      <footer class="modal-foot">
        <UiButton :disabled="busy" @click="deleting = null">取消</UiButton
        ><UiButton kind="danger" :disabled="busy" :loading="busy" @click="remove"
          >确认删除</UiButton
        >
      </footer></AppDialog
    >
  </section>
</template>
