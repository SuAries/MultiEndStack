<script setup lang="ts">
import { computed, type PropType } from 'vue';
import type { MenuInput, MenuMeta, MenuType, Permission } from '@/api';
import { UiInput, UiSelect, UiSwitch } from '@/ui';
const props=defineProps({ modelValue:{type:Object as PropType<MenuInput>,required:true}, permissions:{type:Array as PropType<Permission[]>,required:true}, disabled:Boolean });
const emit=defineEmits(['update:modelValue']);
const type=computed(()=>props.modelValue.type??'page');
const meta=computed(()=>props.modelValue.meta??{});
function setType(value:string){emit('update:modelValue',{...props.modelValue,type:value as MenuType});}
function setMeta(key:keyof MenuMeta,value:string|boolean){emit('update:modelValue',{...props.modelValue,meta:{...meta.value,[key]:value}});}
const textFields=[{key:'routeName',label:'路由名称'},{key:'redirect',label:'重定向路径'},{key:'activePath',label:'激活菜单路径'},{key:'extraIcon',label:'附加图标'}] as const;
const switches=[{key:'keepAlive',label:'缓存页面'},{key:'hiddenTag',label:'隐藏页签'},{key:'fixedTag',label:'固定页签'},{key:'showParent',label:'显示父级菜单'},{key:'frameLoading',label:'内嵌页加载提示'}] as const;
function switchValue(key:(typeof switches)[number]['key']){return key==='showParent' ? meta.value[key]!==false : !!meta.value[key];}
</script>
<template>
  <section class="menu-options"><h3>菜单类型与路由行为</h3><div class="form-grid"><label class="field wide"><span>菜单类型</span><UiSelect :model-value="type" :disabled="disabled" aria-label="菜单类型" :options="[{label:'目录',value:'directory'},{label:'页面',value:'page'},{label:'内嵌页面',value:'iframe'},{label:'外部链接',value:'external'},{label:'按钮权限',value:'button'}]" @update:model-value="setType" /></label>
    <label v-if="type==='iframe'||type==='external'" class="field wide"><span>目标地址</span><UiInput :model-value="meta.externalUrl??''" :disabled="disabled" aria-label="目标地址" placeholder="https://example.com" @update:model-value="setMeta('externalUrl',$event)" /></label>
    <label v-if="type==='button'" class="field wide"><span>按钮权限标识</span><UiSelect :model-value="meta.authCode??''" :disabled="disabled" aria-label="按钮权限标识" :options="[{label:'请选择权限',value:''},...permissions.map(item=>({label:item.name+' · '+item.code,value:item.code}))]" @update:model-value="setMeta('authCode',$event)" /></label>
    <label v-for="field in textFields" :key="field.key" class="field"><span>{{ field.label }}</span><UiInput :model-value="meta[field.key]??''" :disabled="disabled" :aria-label="field.label" @update:model-value="setMeta(field.key,$event)" /></label>
    <label class="field"><span>进入动画</span><UiSelect :model-value="meta.enterTransition??''" :disabled="disabled" aria-label="进入动画" :options="[{label:'无动画',value:''},{label:'淡入',value:'fade'},{label:'滑入',value:'slide'}]" @update:model-value="setMeta('enterTransition',$event)" /></label><label class="field"><span>离开动画</span><UiSelect :model-value="meta.leaveTransition??''" :disabled="disabled" aria-label="离开动画" :options="[{label:'无动画',value:''},{label:'淡出',value:'fade'},{label:'滑出',value:'slide'}]" @update:model-value="setMeta('leaveTransition',$event)" /></label>
  </div><div class="checkboxes"><label v-for="field in switches" :key="field.key" class="check-label"><UiSwitch :model-value="switchValue(field.key)" :disabled="disabled" :aria-label="field.label" @update:model-value="setMeta(field.key,$event)" />{{ field.label }}</label></div><p class="field-hint">目录和按钮不会成为可执行组件。页面组件和按钮权限使用本地白名单，外链只接受安全地址。</p></section>
</template>
