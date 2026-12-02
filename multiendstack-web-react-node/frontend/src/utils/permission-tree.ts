import type { Menu } from '../api';
import { pagePermissions } from '../utils/navigation';
export interface PermissionNode { menu: Menu; depth: number; parent: number | null; descendants: number[] }
/** Stable, bounded tree traversal shared by all UI libraries and both frameworks. */
export function permissionNodes(menus: Menu[]): PermissionNode[] {
  const byId = new Map(menus.map(menu => [menu.id, menu]));
  const result: PermissionNode[] = [];
  const visited = new Set<number>();
  function descendants(id: number, seen = new Set<number>()): number[] {
    if (seen.has(id)) return [];
    const next = new Set(seen).add(id);
    return menus.filter(menu => menu.parentId === id).flatMap(menu => [menu.id,...descendants(menu.id,next)]);
  }
  function walk(parent: number | null, depth: number) {
    for(const menu of menus.filter(menu => menu.parentId === parent || parent === null && menu.parentId != null && !byId.has(menu.parentId)).sort((a,b)=>a.sortOrder-b.sortOrder || a.id-b.id)) {
      if(visited.has(menu.id)) continue;
      visited.add(menu.id); result.push({menu,depth,parent:menu.parentId,descendants:descendants(menu.id)}); walk(menu.id,depth+1);
    }
  }
  walk(null,0);
  return result;
}
export function toggleMenuSelection(menus: Menu[], selected: number[], id: number, checked: boolean, linked: boolean): number[] {
  const values=new Set(selected); const nodes=permissionNodes(menus); const node=nodes.find(node=>node.menu.id===id);
  if(!node) return selected;
  for(const target of [id,...(linked?node.descendants:[])]) if(checked) values.add(target); else values.delete(target);
  if(checked && linked) { let current=node.parent; const seen=new Set<number>(); while(current!=null && !seen.has(current)) {seen.add(current);values.add(current);current=menus.find(menu=>menu.id===current)?.parentId??null;} }
  return [...values];
}
export function selectionPermissions(menus: Menu[], ids: number[], previous: string[], can: (permission:string)=>boolean): string[] {
  const permissions=new Set(previous);
  for(const menu of menus.filter(menu=>ids.includes(menu.id))) for(const permission of [menu.permission,pagePermissions[menu.pageKey],menu.meta?.authCode]) if(permission && can(permission)) permissions.add(permission);
  return [...permissions];
}
export function filteredPermissionNodes(nodes: PermissionNode[], query: string, expanded: boolean): PermissionNode[] {
  const text=query.trim().toLocaleLowerCase();
  if(!text) return expanded?nodes:nodes.filter(node=>node.depth===0);
  const matches=new Set(nodes.filter(node=>[node.menu.title,node.menu.path,node.menu.meta?.authCode??''].some(value=>value.toLocaleLowerCase().includes(text))).flatMap(node=>[node.menu.id,...node.descendants]));
  for(const node of nodes) if(node.descendants.some(id=>matches.has(id))) matches.add(node.menu.id);
  return nodes.filter(node=>matches.has(node.menu.id));
}

export function permissionsAfterMenuChange(menus:Menu[], before:number[], after:number[], permissions:string[], can:(permission:string)=>boolean): string[] {
  const required=(ids:number[])=>new Set(menus.filter(menu=>ids.includes(menu.id)).flatMap(menu=>[menu.permission,pagePermissions[menu.pageKey],menu.meta?.authCode].filter((value):value is string=>!!value)));
  const old=required(before),next=required(after);
  return [...new Set([...permissions.filter(permission=>!old.has(permission)||next.has(permission)),...[...next].filter(can)])];
}
