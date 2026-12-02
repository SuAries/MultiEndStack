<script setup lang="ts">
import { computed, ref } from 'vue';
import { api, type Role, type RoleInput } from '@/api';
import { reportError, reportSuccess, reportValidation } from '@/utils/feedback';
import { admin } from '@/store/session';
import { useResource } from '@/store/app';
import { UiButton, UiInput, UiSelect, UiTable, UiPagination, UiCheckbox, UiSwitch } from '@/ui';
import AppIcon from '@/components/AppIcon.vue';
import AppDialog from '@/components/AppDialog.vue';
import RoleMenuPanel from './RoleMenuPanel.vue';
const resource = useResource(async () => ({
  roles: await api.roles(),
  permissions: await api.permissions(),
}));
const { data, loading, error } = resource;
const permissionName = (code: string) =>
  data.value?.permissions.find((item) => item.code === code)?.name ?? code;
const editing = ref<number | null | undefined>();
const readOnly = ref(false);
const form = ref<RoleInput>({ code: '', name: '', permissions: [] });
const busy = ref(false);
const formError = ref('');
const deleting = ref<Role | null>(null);
const menuRole = ref<Role | null>(null);
const searchForm = ref({ name: '', code: '', enabled: '' });
const applied = ref({ ...searchForm.value });
const page = ref(1);
const filtered = computed(() => (data.value?.roles ?? []).filter(role => role.name.includes(applied.value.name.trim()) && role.code.includes(applied.value.code.trim()) && (!applied.value.enabled || String(role.enabled !== false) === applied.value.enabled)));
const rows = computed(() => filtered.value.slice((page.value-1)*10,page.value*10));
function search() { applied.value = { ...searchForm.value }; page.value = 1; }
function reset() { searchForm.value = { name: '', code: '', enabled: '' }; search(); }
const groups = computed(() => [
  ...new Set(data.value?.permissions.map((item) => item.module) ?? []),
]);
const columns = [
  { key: 'name', title: '角色名称' },
  { key: 'code', title: '角色标识' },
  { key: 'permissions', title: '权限范围', width: 300 },
  { key: 'enabled', title: '状态' },
  { key: 'remark', title: '备注' },
  { key: 'builtIn', title: '类型' },
  { key: 'actions', title: '操作', width: 250 },
];
function open(role?: Role) {
  editing.value = role?.id ?? null;
  readOnly.value = !!role?.builtIn || !admin.can('roles:write');
  form.value = role
    ? { code: role.code, name: role.name, permissions: [...role.permissions], enabled: role.enabled !== false, remark: role.remark ?? '' }
    : { code: '', name: '', permissions: [], enabled: true, remark: '' };
  formError.value = '';
}
async function save() {
  if (busy.value || readOnly.value || editing.value === undefined) return;
  formError.value = '';
  if (!/^[a-z][a-z0-9_-]{1,63}$/.test(form.value.code) || !form.value.name.trim()) {
    formError.value = reportValidation('角色标识须为至少两位小写字母、数字或短横线，并填写角色名称');
    return;
  }
  busy.value = true;
  try {
    await api.saveRole(editing.value, form.value);
    editing.value = undefined;
    reportSuccess('角色权限已保存，现有会话将在下次请求时使用新权限');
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
    await api.deleteRole(deleting.value.id);
    deleting.value = null;
    reportSuccess('角色已删除');
    await resource.reload();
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
      <h1>角色管理</h1>
      <p>以角色组织访问范围，服务端会在每次请求时重新校验权限。</p>
    </header>
    <form class="panel filters" @submit.prevent="search"><label class="field"><span>角色名称</span><UiInput v-model="searchForm.name" aria-label="筛选角色名称" /></label><label class="field"><span>角色标识</span><UiInput v-model="searchForm.code" aria-label="筛选角色标识" /></label><label class="field short"><span>状态</span><UiSelect v-model="searchForm.enabled" aria-label="筛选角色状态" :options="[{label:'全部状态',value:''},{label:'已启用',value:'true'},{label:'已停用',value:'false'}]" /></label><UiButton kind="primary" html-type="submit">搜索</UiButton><UiButton @click="reset">重置</UiButton></form>
    <div class="role-management" :class="{ 'with-permissions': !!menuRole }"><div class="panel">
      <div class="toolbar">
        <UiButton
          v-if="admin.can('roles:write')"
          kind="primary"
          :disabled="loading || !!error"
          @click="open()"
          ><AppIcon name="plus" /> 新增角色</UiButton
        ><span v-else>角色列表</span
        ><UiButton aria-label="刷新角色" :disabled="loading" @click="resource.reload"
          ><AppIcon name="refresh"
        /></UiButton>
      </div>
      <div v-if="error" class="status-line" role="status">加载失败{{ data ? '，当前显示上次数据。' : '' }} <UiButton @click="resource.reload">重试</UiButton></div>
      <div v-if="loading" class="status-line" role="status">正在加载角色…</div>
      <div v-if="data" class="table-scroll">
        <UiTable :rows="rows" :columns="columns" :loading="loading"
          ><template #permissions="{ row }"
            ><span class="tag">{{ row.permissions.length }} 项权限</span
            ><span
              v-for="item in row.permissions.slice(0, 2)"
              :key="item"
              class="tag"
              :title="item"
              >{{ permissionName(item) }}</span
            ></template
          ><template #enabled="{ row }"><span :class="['tag',row.enabled === false ? 'muted' : 'success']">{{ row.enabled === false ? '已停用' : '已启用' }}</span></template><template #builtIn="{ row }"
            ><span class="tag">{{ row.builtIn ? '内置受保护' : '自定义' }}</span></template
          ><template #actions="{ row }"
            ><div class="row-actions">
              <UiButton kind="text" :disabled="loading || !!error" @click="open(row)">{{
                row.builtIn || !admin.can('roles:write') ? '查看' : '配置权限'
              }}</UiButton><UiButton kind="text" :disabled="loading || !!error" @click="menuRole = row">菜单权限</UiButton><UiButton
                v-if="!row.builtIn && admin.can('roles:delete')"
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
      <div class="pagination">
        <UiPagination
          :total="filtered.length"
          :page="page"
          :page-size="10"
          :page-sizes="[10]"
          @update:page="page = $event"
        />
      </div>
    </div><RoleMenuPanel v-if="menuRole" :key="menuRole.id" :role="menuRole" @close="menuRole = null" @saved="resource.reload" /></div>
    <AppDialog
      v-if="editing !== undefined"
      :title="readOnly ? '查看角色权限' : editing === null ? '新增角色' : '配置角色权限'"
      :busy="busy"
      @close="editing = undefined"
      ><form @submit.prevent="save">
        <div class="modal-body">
          <div v-if="formError" class="notice error" role="alert">{{ formError }}</div>
<div v-if="readOnly" class="notice info">
            内置角色受系统保护，或当前账号仅具有查看权限。
          </div>
          <div class="form-grid">
            <label class="field"
              ><span>角色名称</span
              ><UiInput
                v-model="form.name"
                aria-label="角色名称"
                :disabled="busy || readOnly" /></label
            ><label class="field"
              ><span>角色标识</span
              ><UiInput v-model="form.code" aria-label="角色标识" :disabled="busy || readOnly"
            /></label>
          </div>
          <div class="form-grid"><label class="field"><span>角色备注</span><UiInput v-model="form.remark" aria-label="角色备注" :disabled="busy || readOnly" /></label><label class="check-label"><UiSwitch v-model="form.enabled" :disabled="busy || readOnly" aria-label="启用角色" />启用角色</label></div>
          <div class="permission-groups">
            <section v-for="group in groups" :key="group" class="permission-group">
              <h3>{{ group }}</h3>
              <div class="checkboxes">
                <UiCheckbox
                  v-for="permission in data?.permissions.filter((item) => item.module === group)"
                  :key="permission.code"
                  v-model="form.permissions"
                  :value="permission.code"
                  :disabled="busy || readOnly || !admin.can(permission.code)"
                  >{{ permission.name }}</UiCheckbox
                >
              </div>
            </section>
          </div>
        </div>
        <footer class="modal-foot">
          <UiButton :disabled="busy" @click="editing = undefined">{{
            readOnly ? '关闭' : '取消'
          }}</UiButton          ><UiButton
            v-if="!readOnly"
            kind="primary"
            html-type="submit"
            :disabled="busy"
            :loading="busy"
            >{{ editing === null ? '保存角色' : '保存权限' }}</UiButton
          >
        </footer>
      </form></AppDialog
    ><AppDialog v-if="deleting" title="删除角色" :busy="busy" @close="deleting = null"
      ><div class="modal-body">
        <div v-if="formError" class="notice error" role="alert">{{ formError }}</div>
<p>确认删除「{{ deleting.name }}」？已分配给用户的角色需要先解除关联。</p>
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
