<script setup lang="ts">
import {computed, ref} from 'vue'
import { reportError, reportSuccess, reportValidation } from '@/utils/feedback';
import {api, type UserInput, type UserRow} from '@/api'
import {admin, validatePassword} from '@/store/session'
import {avatarIds, avatarUrl, departmentOptions, departmentRows, editUser, newUser, prepareUserInput, protectedUser, userValidation} from '@/utils/admin-directory'
import {useResource, useAdmin} from '@/store/app'
import { UiButton, UiInput, UiSelect, UiTable, UiPagination, UiCheckbox, UiSwitch, UiTextarea } from '@/ui'
import AppDialog from '@/components/AppDialog.vue'
type Operation = {kind: 'roles' | 'password' | 'status' | 'delete'; row: UserRow} | {kind: 'batch'; ids: number[]}
const current = useAdmin()
const search = ref(''),
  phone = ref(''),
  status = ref(''),
  treeSearch = ref(''),
  collapsed = ref(new Set<number>())
const query = ref({search: '', phone: '', status: '', deptId: undefined as number | undefined, page: 1, size: 10})
const selected = ref<number[]>([])
const resource = useResource(async () => {
  const q = query.value
  let users = await api.users(q.search, q.status, q.page, {phone: q.phone, deptId: q.deptId, size: q.size})
  const last = Math.max(1, Math.ceil(users.total / q.size))
  if (q.page > last) {
    q.page = last
    users = await api.users(q.search, q.status, q.page, {phone: q.phone, deptId: q.deptId, size: q.size})
  }
  const [roles, departments] = await Promise.all([api.roleOptions(), api.departmentOptions()])
  return {users, roles, departments}
})
const {data, loading, error} = resource
const editing = ref<number | null | undefined>(),
  form = ref<UserInput>(newUser()),
  operation = ref<Operation | null>(null),
  roles = ref<string[]>([]),
  password = ref('')
const busy = ref(false),
  formError = ref('')
const locked = computed(() => busy.value || loading.value || !!error.value)
const guarded = (row: UserRow) => protectedUser(row, current.value.user?.id)
const tree = computed(() => departmentRows(data.value?.departments ?? [], treeSearch.value, collapsed.value))
const eligible = computed(() => (data.value?.users.items ?? []).filter((row) => !guarded(row)).map((row) => row.id))
const maxPage = computed(() => Math.max(1, Math.ceil((data.value?.users.total ?? 0) / query.value.size)))
const departmentChoices = computed(() => departmentOptions(data.value?.departments ?? []).map((item) => (item.value === '' ? {...item, label: '未分配部门'} : item)))
const title = computed(() =>
  operation.value?.kind === 'batch'
    ? '批量删除用户'
    : operation.value
      ? {roles: '分配角色', password: '重置密码', status: '更改账号状态', delete: '删除用户'}[operation.value.kind]
      : ''
)
const genderLabel = (value?: string) => ({male: '男', female: '女', unknown: '未设置'})[value as 'male' | 'female' | 'unknown'] ?? '未设置'
function setGender(value: string) {
  form.value.gender = value as UserInput['gender']
}
const columns = [
  {key: 'selection', title: '选择', width: 44},
  {key: 'user', title: '用户', width: 185},
  {key: 'gender', title: '性别', width: 56},
  {key: 'department', title: '部门', width: 105},
  {key: 'phone', title: '手机号码', width: 120},
  {key: 'enabled', title: '状态', width: 72},
  {key: 'createdAt', title: '创建时间', width: 148},
  {key: 'actions', title: '操作', width: 205, fixed: 'right' as const}
]
function reload() {
  selected.value = []
  void resource.reload()
}
function filter(reset = false) {
  Object.assign(query.value, {
    search: reset ? '' : search.value,
    phone: reset ? '' : phone.value,
    status: reset ? '' : status.value,
    page: 1,
    ...(reset ? {deptId: undefined} : {})
  })
  if (reset) {
    search.value = ''
    phone.value = ''
    status.value = ''
  }
  reload()
}
function chooseDepartment(id?: number) {
  query.value.deptId = id
  query.value.page = 1
  reload()
}
function changePage(page: number) {
  query.value.page = Math.max(1, Math.min(page, maxPage.value))
  reload()
}
function selectUser(id: number, checked: boolean) {
  selected.value = checked ? [...new Set([...selected.value, id])] : selected.value.filter((value) => value !== id)
}
function toggleTree(id: number) {
  const next = new Set(collapsed.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  collapsed.value = next
}
function selectPage() {
  selected.value = eligible.value.every((id) => selected.value.includes(id)) ? [] : [...eligible.value]
}
function pageSize(value: string | number) {
  query.value.size = Number(value)
  query.value.page = 1
  reload()
}
function open(row?: UserRow) {
  operation.value = null
  editing.value = row?.id ?? null
  form.value = row ? editUser(row) : newUser()
  formError.value = ''
}
function start(kind: 'roles' | 'password' | 'status' | 'delete', row: UserRow) {
  editing.value = undefined
  operation.value = {kind, row}
  roles.value = [...row.roles]
  password.value = ''
  formError.value = ''
}
function startBatch() {
  operation.value = {kind: 'batch', ids: [...selected.value]}
  formError.value = ''
}
async function save() {
  if (busy.value || editing.value === undefined) return
  const payload = prepareUserInput(form.value)
  const problem = userValidation(payload, editing.value === null)
  if (problem) {
    formError.value = reportValidation(problem)
    return
  }
  form.value = payload
  busy.value = true
  formError.value = ''
  try {
    await api.saveUser(editing.value, payload)
    editing.value = undefined
    reportSuccess('用户已保存')
    selected.value = []
    await resource.reload()
    await admin.refresh()
  } catch (cause) {
    formError.value = reportError(cause)
  } finally {
    busy.value = false
  }
}
async function confirm() {
  const action = operation.value
  if (!action || busy.value) return
  formError.value = ''
  if (action.kind === 'password' && !validatePassword(password.value)) {
    formError.value = reportError('密码至少 6 个字符，UTF-8 编码最多 72 字节')
    return
  }
  if (action.kind === 'roles' && !roles.value.length) {
    formError.value = reportError('至少选择一个角色')
    return
  }
  busy.value = true
  try {
    if (action.kind === 'batch') await api.deleteUsers(action.ids)
    else if (action.kind === 'delete') await api.deleteUser(action.row.id)
    else if (action.kind === 'roles') await api.assignUserRoles(action.row.id, roles.value)
    else if (action.kind === 'password') await api.resetUserPassword(action.row.id, password.value)
    else await api.setUserEnabled(action.row.id, !action.row.enabled)
    operation.value = null
    password.value = ''
    selected.value = []
    reportSuccess('用户操作已完成')
    await resource.reload()
  } catch (cause) {
    formError.value = reportError(cause)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section>
    <header class="page-heading">
      <h1>用户管理</h1>
      <p>按部门管理账号、资料、角色与登录状态。</p>
    </header>
    <div class="directory-layout">
      <aside class="panel directory-tree">
        <h2>部门目录</h2>
        <UiInput
          v-model="treeSearch"
          aria-label="搜索部门"
          placeholder="搜索部门名称" />
        <ul class="directory-tree-list">
          <li>
            <div class="directory-tree-item">
              <button
                class="directory-tree-label"
                :aria-pressed="query.deptId === undefined"
                @click="chooseDepartment()">
                全部部门
              </button>
            </div>
          </li>
          <li
            v-for="item in tree"
            :key="item.id"
            :style="{paddingLeft: item.depth * 14 + 'px'}">
            <div class="directory-tree-item">
              <button
                v-if="item.hasChildren"
                class="directory-tree-toggle"
                :aria-label="(collapsed.has(item.id) ? '展开' : '收起') + item.name"
                :aria-expanded="!collapsed.has(item.id)"
                @click="toggleTree(item.id)">
                {{ collapsed.has(item.id) ? '▸' : '▾' }}</button
              ><span
                v-else
                style="width: 24px" /><button
                class="directory-tree-label"
                :disabled="loading"
                :aria-pressed="query.deptId === item.id"
                @click="chooseDepartment(item.id)">
                {{ item.name }}
              </button>
            </div>
          </li>
        </ul>
        <p
          v-if="!tree.length"
          class="field-hint">
          暂无匹配部门
        </p>
        <p class="field-hint">点击部门仅筛选该部门直属用户。</p>
      </aside>
      <div class="panel directory-content">
        <form
          class="filters"
          @submit.prevent="filter()">
          <label class="field"
            ><span>用户名称</span
            ><UiInput
              v-model="search"
              aria-label="搜索用户"
              placeholder="账号或昵称" /></label
          ><label class="field"
            ><span>手机号码</span
            ><UiInput
              v-model="phone"
              aria-label="筛选手机号"
              placeholder="输入手机号码" /></label
          ><label class="field short"
            ><span>状态</span
            ><UiSelect
              v-model="status"
              aria-label="筛选状态"
              :options="[
                {label: '全部状态', value: ''},
                {label: '仅启用', value: 'true'},
                {label: '仅停用', value: 'false'}
              ]"
          /></label>
          <div class="filter-actions">
            <UiButton
              html-type="submit"
              kind="primary"
              :disabled="loading || busy"
              >查询</UiButton
            ><UiButton
              :disabled="loading || busy"
              @click="filter(true)"
              >重置</UiButton
            >
          </div>
        </form>
        <div class="toolbar">
          <div class="row-actions">
            <UiButton
              v-if="admin.can('users:write')"
              kind="primary"
              :disabled="locked"
              @click="open()"
              >新增用户</UiButton
            ><template v-if="admin.can('users:delete')"
              ><UiButton
                :disabled="locked || !eligible.length"
                @click="selectPage"
                >选择本页</UiButton
              ><UiButton
                kind="danger"
                :disabled="locked || !selected.length"
                @click="startBatch"
                >批量删除</UiButton
              ></template
            >
          </div>
          <UiButton
            aria-label="刷新用户"
            :disabled="loading || busy"
            @click="reload"
            >刷新</UiButton
          >
        </div>
        <div
          v-if="selected.length"
          class="directory-selection">
          已选择 {{ selected.length }} 项<UiButton
            kind="text"
            :disabled="busy"
            @click="selected = []"
            >取消选择</UiButton
          >
        </div>
        <div
          v-if="error"
          class="status-line"
          role="status">
          加载失败{{ data ? '，当前显示上次数据。' : ''
          }}<UiButton
            :disabled="loading"
            @click="reload"
            >重试</UiButton
          >
        </div>
        <div
          v-if="loading"
          class="status-line"
          role="status">
          正在加载用户…
        </div>
        <template v-if="data"
          ><div class="table-scroll">
            <UiTable
              :rows="data.users.items"
              :columns="columns"
              :loading="loading"
              ><template #selection="{row}"
                ><UiCheckbox
                  :model-value="selected.includes(row.id)"
                  :aria-label="'选择用户 ' + row.username"
                  :disabled="locked || guarded(row) || !admin.can('users:delete')"
                  @update:model-value="selectUser(row.id, $event)" /></template
              ><template #user="{row}"
                ><div class="directory-user-cell">
                  <img
                    class="directory-avatar"
                    :src="avatarUrl(row.avatar)"
                    :alt="row.displayName + '的头像'" />
                  <div class="directory-user-meta">
                    <strong
                      >{{ row.username
                      }}<small
                        v-if="guarded(row)"
                        class="directory-protected">
                        · 受保护</small
                      ></strong
                    >
                    <small>{{ row.displayName }}</small>
                  </div>
                </div></template
              ><template #gender="{row}">{{ genderLabel(row.gender) }}</template
              ><template #department="{row}">{{ data.departments.find((item) => item.id === row.deptId)?.name ?? (row.deptId ? '部门 #' + row.deptId : '未分配') }}</template
              ><template #enabled="{row}"
                ><span
                  class="status"
                  :class="{disabled: !row.enabled}"
                  >{{ row.enabled ? '启用' : '停用' }}</span
                ></template
              ><template #createdAt="{row}">{{ new Date(row.createdAt).toLocaleString('zh-CN', {hour12: false}) }}</template
              ><template #actions="{row}"
                ><div class="directory-operation">
                  <template v-if="admin.can('users:write')"
                    ><UiButton
                      kind="text"
                      :disabled="locked"
                      @click="open(row)"
                      >编辑</UiButton
                    ><UiButton
                      kind="text"
                      :disabled="locked || guarded(row)"
                      @click="start('roles', row)"
                      >分配角色</UiButton
                    ><UiButton
                      kind="text"
                      :disabled="locked"
                      @click="start('password', row)"
                      >重置密码</UiButton
                    ><UiButton
                      kind="text"
                      :disabled="locked || guarded(row)"
                      @click="start('status', row)"
                      >{{ row.enabled ? '停用' : '启用' }}</UiButton
                    ></template
                  ><UiButton
                    v-if="admin.can('users:delete') && !guarded(row)"
                    kind="text"
                    class="danger-text"
                    :disabled="locked"
                    @click="start('delete', row)"
                    >删除</UiButton
                  ><span
                    v-if="!admin.can('users:write')"
                    class="field-hint"
                    >只读</span
                  >
                </div></template
              ></UiTable
            >
          </div>
          <div class="pagination">
            <UiPagination
              :total="data.users.total"
              :page="query.page"
              :page-size="query.size"
              :disabled="loading || busy"
              @update:page="changePage"
              @update:page-size="pageSize"
            />
          </div></template
        >
      </div>
    </div>
    <AppDialog
      v-if="editing !== undefined"
      :title="editing === null ? '新增用户' : '编辑用户'"
      :busy="busy"
      @close="editing = undefined"
      ><form @submit.prevent="save">
        <div class="modal-body">
          <div v-if="formError" class="notice error" role="alert">{{ formError }}</div>
          <div class="form-grid">
            <label class="field"
              ><span>账号</span
              ><UiInput
                v-model="form.username"
                aria-label="用户账号"
                :disabled="busy || editing !== null" /></label
            ><label class="field"
              ><span>昵称</span
              ><UiInput
                v-model="form.displayName"
                aria-label="用户姓名"
                :disabled="busy" /></label
            ><label class="field"
              ><span>邮箱</span
              ><UiInput
                v-model="form.email"
                type="email"
                aria-label="用户邮箱"
                :disabled="busy" /></label
            ><label class="field"
              ><span>手机号码</span
              ><UiInput
                :model-value="form.phone ?? ''"
                aria-label="用户手机号"
                :disabled="busy"
                @update:model-value="form.phone = $event" /></label
            ><label class="field"
              ><span>性别</span
              ><UiSelect
                :model-value="form.gender ?? 'unknown'"
                @update:model-value="setGender"
                aria-label="用户性别"
                :disabled="busy"
                :options="[
                  {label: '未设置', value: 'unknown'},
                  {label: '男', value: 'male'},
                  {label: '女', value: 'female'}
                ]" /></label
            ><label class="field"
              ><span>所属部门</span
              ><UiSelect
                :model-value="String(form.deptId ?? '')"
                aria-label="用户部门"
                :disabled="busy"
                :options="departmentChoices"
                @update:model-value="form.deptId = $event ? Number($event) : null" /></label
            ><label
              v-if="editing === null"
              class="field wide"
              ><span>初始密码</span
              ><UiInput
                v-model="form.password"
                aria-label="用户密码"
                type="password"
                autocomplete="new-password"
                :disabled="busy"
            /></label>
            <div class="field wide">
              <span>分配角色</span>
              <div class="checkboxes">
                <UiCheckbox
                  v-for="role in data?.roles"
                  :key="role.code"
                  v-model="form.roles"
                  :value="role.code"
                  :disabled="busy || (editing !== null && form.roles.includes('admin'))"
                  >{{ role.name }}</UiCheckbox
                >
              </div>
            </div>
            <div class="field wide">
              <span>选择头像</span>
              <div class="directory-avatar-grid">
                <label
                  v-for="id in avatarIds"
                  :key="id"
                  ><input
                    v-model="form.avatar"
                    type="radio"
                    name="avatar"
                    :aria-label="'头像 ' + id.slice(7)"
                    :value="id"
                    :disabled="busy" /><img
                    :src="avatarUrl(id)"
                    alt="原创人物头像"
                /></label>
              </div>
            </div>
            <label class="field wide"
              ><span>备注</span
              ><UiTextarea v-model="form.remark"
                
                aria-label="用户备注"
                :disabled="busy"
                :maxlength="500"  /></label
            ><label class="check-label wide"
              ><UiSwitch
                v-model="form.enabled"
                :disabled="busy || (editing !== null && form.roles.includes('admin'))"
                aria-label="启用账号" />启用账号</label
            >
          </div>
        </div>
        <footer class="modal-foot">
          <UiButton
            :disabled="busy"
            @click="editing = undefined"
            >取消</UiButton
          ><UiButton
            html-type="submit"
            kind="primary"
            :loading="busy"
            :disabled="busy"
            >保存用户</UiButton
          >
        </footer>
      </form></AppDialog
    >
    <AppDialog
      v-if="operation"
      :title="title"
      :busy="busy"
      @close="operation = null"
      ><div class="modal-body">
        <div v-if="formError" class="notice error" role="alert">{{ formError }}</div>
        <template v-if="operation.kind === 'roles'"
          ><p>为 {{ operation.row.username }} 分配角色；旧登录会话会失效。</p>
          <div class="checkboxes">
            <UiCheckbox
              v-for="role in data?.roles"
              :key="role.code"
              v-model="roles"
              :value="role.code"
              :disabled="busy"
              >{{ role.name }}</UiCheckbox
            >
          </div></template
        ><label
          v-else-if="operation.kind === 'password'"
          class="field"
          ><span>为 {{ operation.row.username }} 设置新密码（原登录会话将失效）</span
          ><UiInput
            v-model="password"
            aria-label="重置用户密码"
            type="password"
            autocomplete="new-password"
            :disabled="busy"
        /></label>
        <p v-else>
          {{
            operation.kind === 'batch'
              ? '确认删除选中的 ' + operation.ids.length + ' 个账号？该操作会移除角色关联。'
              : operation.kind === 'delete'
                ? '确认删除账号「' + operation.row.username + '」？'
                : '确认' + (operation.row.enabled ? '停用' : '启用') + '账号「' + operation.row.username + '」？旧登录会话将失效。'
          }}
        </p>
      </div>
      <footer class="modal-foot">
        <UiButton
          :disabled="busy"
          @click="operation = null"
          >取消</UiButton
        ><UiButton
          :kind="operation.kind === 'batch' || operation.kind === 'delete' ? 'danger' : 'primary'"
          :loading="busy"
          :disabled="busy"
          @click="confirm"
          >确认{{ operation.kind === 'batch' || operation.kind === 'delete' ? '删除' : '保存' }}</UiButton
        >
      </footer></AppDialog
    >
  </section>
</template>
