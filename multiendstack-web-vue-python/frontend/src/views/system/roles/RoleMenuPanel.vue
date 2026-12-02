<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue';
import { api, type Role } from '@/api';
import { reportError, reportSuccess } from '@/utils/feedback';
import { admin } from '@/store/session';
import { filteredPermissionNodes, permissionNodes, permissionsAfterMenuChange, toggleMenuSelection } from '@/utils/permission-tree';
import { useResource } from '@/store/app';
import { UiButton, UiInput, UiCheckbox, UiSwitch } from '@/ui';
import AppIcon from '@/components/AppIcon.vue';
const props=defineProps({ role:{type:Object as PropType<Role>,required:true} });
const emit=defineEmits(['close','saved']);
const resource=useResource(async()=>({assignment:await api.roleMenus(props.role.id),permissions:await api.permissions()}));
const {data,loading,error}=resource;
const ids=ref<number[]>([]), permissions=ref<string[]>([...props.role.permissions]);
const query=ref(''), expanded=ref(true), linked=ref(true), busy=ref(false), formError=ref('');
const readonly=computed(()=>props.role.builtIn || !admin.can('roles:write'));
watch(data,value=>{if(value){ids.value=[...value.assignment.menuIds];permissions.value=[...props.role.permissions];}});
const nodes=computed(()=>filteredPermissionNodes(permissionNodes(data.value?.assignment.menus??[]),query.value,expanded.value));
const groups=computed(()=>[...new Set(data.value?.permissions.map(item=>item.module)??[])]);
function select(id:number, checked:boolean){ const menus=data.value?.assignment.menus??[]; const previous=ids.value; ids.value=toggleMenuSelection(menus,previous,id,checked,linked.value); permissions.value=permissionsAfterMenuChange(menus,previous,ids.value,permissions.value,admin.can); }
function selectAll(checked:boolean){const previous=ids.value;ids.value=checked?(data.value?.assignment.menus.map(menu=>menu.id)??[]):[];permissions.value=permissionsAfterMenuChange(data.value?.assignment.menus??[],previous,ids.value,permissions.value,admin.can);}
const allSelected = computed(() => data.value ? ids.value.length === data.value.assignment.menus.length && ids.value.length > 0 : false);
async function save(){if(busy.value||readonly.value||loading.value||error.value)return;busy.value=true;formError.value='';try{await api.saveRoleMenus(props.role.id,ids.value,permissions.value);reportSuccess('菜单和按钮权限已保存');await admin.refresh();emit('saved');}catch(cause){formError.value=reportError(cause);}finally{busy.value=false;}}
</script>
<template>
  <aside class="panel role-menu-panel" aria-label="菜单权限配置">
    <header class="toolbar"><h2>{{ role.name }} · 菜单权限</h2><button class="icon-button" aria-label="关闭菜单权限" :disabled="busy" @click="emit('close')"><AppIcon name="close" /></button></header>
    <div class="role-menu-body">
      <div v-if="formError" class="notice error" role="alert">{{ formError }}</div>
      <p class="field-hint">菜单决定页面入口，接口权限决定可执行操作。保存后服务端立即使用新授权。</p>
      <div v-if="readonly" class="notice info">内置角色受保护，或当前账号仅可查看。</div>
      <div v-if="loading" role="status" class="status-line">正在加载菜单权限…</div>
      <div v-if="error" class="status-line" role="status">加载失败 <UiButton @click="resource.reload">重试</UiButton></div>
<template v-if="data">
        <UiInput v-model="query" aria-label="搜索权限菜单" placeholder="搜索菜单、路径或权限标识" />
        <div class="tree-controls"><label class="check-label"><UiCheckbox :model-value="allSelected" :disabled="readonly||busy||loading||!!error" aria-label="全选菜单" @update:model-value="selectAll($event)" />全选</label><label class="check-label"><UiSwitch v-model="expanded" aria-label="展开全部" />展开全部</label><label class="check-label"><UiSwitch v-model="linked" aria-label="父子联动" />父子联动</label></div>
        <div class="permission-tree"><label v-for="node in nodes" :key="node.menu.id" class="permission-tree-row" :style="{paddingLeft:10+node.depth*20+'px'}"><UiCheckbox :model-value="ids.includes(node.menu.id)" :disabled="readonly||busy||loading||!!error" :aria-label="'选择菜单 '+node.menu.title" @update:model-value="select(node.menu.id,$event)" /><AppIcon :name="node.menu.icon" /><span>{{ node.menu.title }}<small>{{ node.menu.type==='button' ? node.menu.meta?.authCode : node.menu.path }}</small></span></label><p v-if="!nodes.length" class="empty">没有匹配的菜单</p></div>
        <div class="permission-groups"><section v-for="group in groups" :key="group" class="permission-group"><h3>{{ group }} · 接口与按钮</h3><div class="checkboxes"><UiCheckbox v-for="permission in data.permissions.filter(item=>item.module===group)" :key="permission.code" v-model="permissions" :value="permission.code" :disabled="readonly||busy||loading||!!error||!admin.can(permission.code)">{{ permission.name }}</UiCheckbox></div></section></div>
      </template>
    </div>
    <footer class="modal-foot"><UiButton :disabled="busy" @click="emit('close')">关闭</UiButton><UiButton v-if="!readonly" kind="primary" :disabled="busy||loading||!!error||!data" :loading="busy" @click="save">保存菜单权限</UiButton></footer>
  </aside>
</template>
