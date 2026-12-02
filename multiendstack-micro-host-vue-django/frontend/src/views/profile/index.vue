<script setup lang="ts">
import {ref} from 'vue'
import { reportError, reportSuccess, reportValidation } from '@/utils/feedback';
import {useRouter} from 'vue-router'
import {api} from '@/api'
import {admin, validatePassword} from '@/store/session'
import {useAdmin} from '@/store/app'
import {UiButton, UiInput} from '@/ui'
const state = useAdmin()
const router = useRouter()
const displayName = ref(state.value.user?.displayName ?? '')
const email = ref(state.value.user?.email ?? '')
const oldPassword = ref('')
const newPassword = ref('')
const busy = ref(false)
const error = ref('')
async function profile() {
  busy.value = true
  error.value = ''
  try {
    await api.profile(displayName.value, email.value)
    await admin.refresh()
    reportSuccess('个人资料已保存')
  } catch (cause) {
    error.value = reportError(cause)
  } finally {
    busy.value = false
  }
}
async function password() {
  if (!validatePassword(newPassword.value)) {
    error.value = reportValidation('新密码至少 6 个字符，UTF-8 编码最多 72 字节')
    return
  }
  busy.value = true
  error.value = ''
  try {
    await api.password(oldPassword.value, newPassword.value)
    oldPassword.value = ''
    newPassword.value = ''
    admin.clear()
    await router.replace('/login')
  } catch (cause) {
    error.value = reportError(cause)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section>
    <header class="page-heading">
      <h1>个人资料</h1>
      <p>管理你的联系信息与登录密码。</p>
    </header>

    <div
      v-if="error"
      class="notice error"
      role="alert">
      {{ error }}
    </div>
    <div class="profile-grid">
      <form
        class="panel"
        @submit.prevent="profile">
        <h2>基本信息</h2>
        <label class="field"
          ><span>账号</span
          ><UiInput
            :model-value="state.user?.username ?? ''"
            aria-label="当前账号"
            disabled /></label
        ><label class="field"
          ><span>姓名</span
          ><UiInput
            v-model="displayName"
            aria-label="个人姓名"
            :disabled="busy" /></label
        ><label class="field"
          ><span>邮箱</span
          ><UiInput
            v-model="email"
            aria-label="个人邮箱"
            type="email"
            :disabled="busy"
        /></label>
        <div class="field">
          <span>当前角色</span>
          <div>
            <span
              v-for="role in state.user?.roles"
              :key="role"
              class="tag"
              >{{ role }}</span
            >
          </div>
        </div>
        <UiButton
          kind="primary"
          html-type="submit"
          :disabled="busy"
          :loading="busy"
          >保存资料</UiButton
        >
      </form>
      <form
        class="panel"
        @submit.prevent="password">
        <h2>修改密码</h2>
        <label class="field"
          ><span>当前密码</span
          ><UiInput
            v-model="oldPassword"
            aria-label="当前密码"
            type="password"
            autocomplete="current-password"
            :disabled="busy" /></label
        ><label class="field"
          ><span>新密码</span
          ><UiInput
            v-model="newPassword"
            aria-label="新密码"
            type="password"
            autocomplete="new-password"
            :disabled="busy"
        /></label>
        <p
          class="field-hint"
          style="margin-bottom: 20px">
          修改密码后，所有旧会话失效，需要重新登录。
        </p>
        <UiButton
          kind="primary"
          html-type="submit"
          :disabled="busy"
          :loading="busy"
          >更新密码</UiButton
        >
      </form>
    </div>
  </section>
</template>
