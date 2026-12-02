<script setup lang="ts">
import { computed, ref } from 'vue';
import { api, type Department, type DepartmentInput } from '@/api';
import { reportError, reportSuccess, reportValidation } from '@/utils/feedback';
import { admin } from '@/store/session';
import { departmentOptions, departmentRows } from '@/utils/admin-directory';
import { useResource } from '@/store/app';
import { UiButton, UiInput, UiSelect, UiTable, UiSwitch, UiTextarea } from '@/ui';
import AppDialog from '@/components/AppDialog.vue';

const empty = (): DepartmentInput => ({
  parentId: null,
  name: '',
  leader: '',
  phone: '',
  email: '',
  remark: '',
  sortOrder: 0,
  enabled: true,
});

const resource = useResource<Department[]>(() => api.departments());
const { data, loading, error } = resource;
const search = ref('');
const status = ref('');
const filter = ref({ name: '', status: '' });
const collapsed = ref(new Set<number>());
const editing = ref<number | null | undefined>();
const form = ref<DepartmentInput>(empty());
const deleting = ref<Department | null>(null);
const busy = ref(false);
const formError = ref('');
const locked = computed(() => busy.value || loading.value || !!error.value);
const rows = computed(() =>
  departmentRows(data.value ?? [], filter.value.name, collapsed.value).filter(
    (item) => !filter.value.status || String(item.enabled) === filter.value.status,
  ),
);
const columns = [
  { key: 'name', title: '部门名称', width: 260 },
  { key: 'leader', title: '负责人', width: 110 },
  { key: 'phone', title: '手机号码', width: 140 },
  { key: 'email', title: '邮箱', width: 190 },
  { key: 'sortOrder', title: '排序', width: 75 },
  { key: 'enabled', title: '状态', width: 90 },
  { key: 'createdAt', title: '创建时间', width: 180 },
  { key: 'actions', title: '操作', width: 240 },
];

function applyFilter(reset = false) {
  if (reset) {
    search.value = '';
    status.value = '';
    filter.value = { name: '', status: '' };
    return;
  }
  filter.value = { name: search.value, status: status.value };
}

function open(item?: Department, parentId: number | null = null) {
  form.value = item
    ? {
        parentId: item.parentId,
        name: item.name,
        leader: item.leader ?? '',
        phone: item.phone ?? '',
        email: item.email ?? '',
        remark: item.remark ?? '',
        sortOrder: item.sortOrder,
        enabled: item.enabled,
      }
    : { ...empty(), parentId };
  editing.value = item?.id ?? null;
  formError.value = '';
}

function toggle(id: number) {
  const next = new Set(collapsed.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  collapsed.value = next;
}

function expandAll() {
  collapsed.value = new Set();
}

function collapseAll() {
  collapsed.value = new Set((data.value ?? []).map((item) => item.id));
}

async function save() {
  if (busy.value || editing.value === undefined) return;
  if (!form.value.name.trim() || form.value.name.length > 100) {
    formError.value = reportValidation('请填写部门名称（最多100字符）');
    return;
  }
  if (
    !Number.isInteger(form.value.sortOrder) ||
    form.value.sortOrder < 0 ||
    form.value.sortOrder > 9999
  ) {
    formError.value = reportValidation('排序须为 0 至 9999 的整数');
    return;
  }
  if (form.value.email && !/^\S+@\S+\.\S+$/.test(form.value.email)) {
    formError.value = reportValidation('邮箱格式无效；可留空');
    return;
  }
  busy.value = true;
  formError.value = '';
  try {
    await api.saveDepartment(editing.value, form.value);
    editing.value = undefined;
    reportSuccess('部门已保存');
    await resource.reload();
  } catch (cause) {
    formError.value = reportError(cause);
  } finally {
    busy.value = false;
  }
}

async function remove() {
  if (!deleting.value || busy.value) return;
  busy.value = true;
  formError.value = '';
  try {
    await api.deleteDepartment(deleting.value.id);
    deleting.value = null;
    reportSuccess('部门已删除');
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
      <h1>部门管理</h1>
      <p>维护组织层级、负责人和部门联系信息。</p>
    </header>
    <div class="panel">
      <form class="filters" @submit.prevent="applyFilter()">
        <label class="field">
          <span>部门名称</span>
          <UiInput v-model="search" aria-label="搜索部门名称" placeholder="输入部门名称" />
        </label>
        <label class="field short">
          <span>状态</span>
          <UiSelect
            v-model="status"
            aria-label="部门状态筛选"
            :options="[
              { label: '全部状态', value: '' },
              { label: '启用', value: 'true' },
              { label: '停用', value: 'false' },
            ]"
          />
        </label>
        <div class="filter-actions">
          <UiButton kind="primary" html-type="submit" :disabled="loading">查询</UiButton>
          <UiButton :disabled="loading" @click="applyFilter(true)">重置</UiButton>
        </div>
      </form>
      <div class="toolbar">
        <div class="row-actions">
          <UiButton v-if="admin.can('departments:write')" kind="primary" :disabled="locked" @click="open()">
            新增部门
          </UiButton>
          <UiButton :disabled="loading" @click="expandAll">全部展开</UiButton>
          <UiButton :disabled="loading" @click="collapseAll">全部收起</UiButton>
        </div>
        <UiButton aria-label="刷新部门" :disabled="loading || busy" @click="resource.reload()">刷新</UiButton>
      </div>
      <div v-if="error" class="status-line" role="status">加载失败{{ data ? '，当前显示上次数据。' : '' }} <UiButton :disabled="loading" @click="resource.reload">重试</UiButton></div>
      <div v-if="loading" class="status-line" role="status">正在加载部门…</div>
      <template v-if="data">
        <div class="table-scroll">
          <UiTable :rows="rows" :columns="columns" :loading="loading">
            <template #name="{ row }">
              <span class="directory-tree-name" :style="{ paddingLeft: row.depth * 20 + 'px' }">
                <button
                  v-if="row.hasChildren"
                  type="button"
                  class="icon-button"
                  :aria-label="(collapsed.has(row.id) ? '展开' : '收起') + row.name"
                  :aria-expanded="!collapsed.has(row.id)"
                  @click="toggle(row.id)"
                >
                  {{ collapsed.has(row.id) ? '▸' : '▾' }}
                </button>
                <span v-else style="width: 26px" />
                {{ row.name }}
              </span>
            </template>
            <template #enabled="{ row }">
              <span class="status" :class="{ disabled: !row.enabled }">{{ row.enabled ? '启用' : '停用' }}</span>
            </template>
            <template #createdAt="{ row }">
              {{ row.createdAt ? new Date(row.createdAt).toLocaleString('zh-CN', { hour12: false }) : '—' }}
            </template>
            <template #actions="{ row }">
              <div class="row-actions">
                <template v-if="admin.can('departments:write')">
                  <UiButton kind="text" :disabled="locked" @click="open(row)">编辑</UiButton>
                  <UiButton kind="text" :disabled="locked" @click="open(undefined, row.id)">新增子部门</UiButton>
                </template>
                <UiButton
                  v-if="admin.can('departments:delete')"
                  kind="text"
                  class="danger-text"
                  :disabled="locked || row.hasChildren"
                  @click="deleting = row; formError = ''"
                >
                  删除
                </UiButton>
                <span v-if="row.hasChildren" class="field-hint">含子部门</span>
                <span v-if="!admin.can('departments:write')" class="field-hint">只读</span>
              </div>
            </template>
          </UiTable>
        </div>
        <div class="pagination">
          <span>共 {{ data.length }} 个部门，当前显示 {{ rows.length }} 个</span>
          <span class="field-hint">删除前请先移除子部门并调整所属用户。</span>
        </div>
      </template>
    </div>

    <AppDialog
      v-if="editing !== undefined"
      :title="editing === null ? '新增部门' : '编辑部门'"
      :busy="busy"
      @close="editing = undefined"
    >
      <form @submit.prevent="save">
        <div class="modal-body">
          <div v-if="formError" class="notice error" role="alert">{{ formError }}</div>
          <div class="form-grid">
            <label class="field wide">
              <span>上级部门</span>
              <UiSelect
                :model-value="String(form.parentId ?? '')"
                aria-label="上级部门"
                :disabled="busy"
                :options="departmentOptions(data ?? [], editing ?? undefined)"
                @update:model-value="form.parentId = $event ? Number($event) : null"
              />
            </label>
            <label class="field">
              <span>部门名称</span>
              <UiInput
                :model-value="form.name"
                aria-label="部门名称"
                :disabled="busy"
                @update:model-value="form.name = $event.slice(0, 100)"
              />
            </label>
            <label class="field">
              <span>负责人</span>
              <UiInput
                :model-value="form.leader ?? ''"
                aria-label="部门负责人"
                :disabled="busy"
                @update:model-value="form.leader = $event.slice(0, 80)"
              />
            </label>
            <label class="field">
              <span>手机号码</span>
              <UiInput
                :model-value="form.phone ?? ''"
                aria-label="部门手机号"
                :disabled="busy"
                @update:model-value="form.phone = $event.slice(0, 32)"
              />
            </label>
            <label class="field">
              <span>邮箱</span>
              <UiInput
                type="email"
                :model-value="form.email ?? ''"
                aria-label="部门邮箱"
                :disabled="busy"
                @update:model-value="form.email = $event.slice(0, 254)"
              />
            </label>
            <label class="field">
              <span>排序</span>
              <UiInput
                type="number"
                :min="0"
                :max="9999"
                :step="1"
                :model-value="String(form.sortOrder)"
                aria-label="部门排序"
                :disabled="busy"
                @update:model-value="form.sortOrder = Number($event)"
              />
            </label>
            <label class="check-label">
              <UiSwitch v-model="form.enabled" :disabled="busy" />
              启用部门
            </label>
            <label class="field wide">
              <span>备注</span>
              <UiTextarea v-model="form.remark"
                
                aria-label="部门备注"
                :maxlength="500"
                :disabled="busy"
               />
            </label>
          </div>
        </div>
        <footer class="modal-foot">
          <UiButton :disabled="busy" @click="editing = undefined">取消</UiButton>
          <UiButton html-type="submit" kind="primary" :disabled="busy" :loading="busy">保存部门</UiButton>
        </footer>
      </form>
    </AppDialog>

    <AppDialog v-if="deleting" title="删除部门" :busy="busy" @close="deleting = null">
      <div class="modal-body">
        <div v-if="formError" class="notice error" role="alert">{{ formError }}</div>
        <p>确认删除部门「{{ deleting.name }}」？存在子部门或用户引用时，后端会拒绝删除。</p>
      </div>
      <footer class="modal-foot">
        <UiButton :disabled="busy" @click="deleting = null">取消</UiButton>
        <UiButton kind="danger" :disabled="busy" :loading="busy" @click="remove">确认删除</UiButton>
      </footer>
    </AppDialog>
  </section>
</template>
