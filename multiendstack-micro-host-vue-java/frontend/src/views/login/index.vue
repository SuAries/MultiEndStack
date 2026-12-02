<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/api';
import { reportError, reportValidation } from '@/utils/feedback';
import { admin, safeReturnPath } from '@/store/session';
import { UiButton, UiInput } from '@/ui';
const route = useRoute();
const router = useRouter();
const username = ref('admin');
const password = ref('123456');
const busy = ref(false);
const error = ref('');
onMounted(() => {
  document.title = '登录 | MultiEndStack';
});
async function submit() {
  if (busy.value) return;
  error.value = '';
  if (!username.value || !password.value) {
    error.value = reportValidation('请输入账号和密码');
    return;
  }
  busy.value = true;
  try {
    await api.login(username.value, password.value);
    password.value = '';
    await admin.refresh();
    await router.replace(
      safeReturnPath(typeof route.query.redirect === 'string' ? route.query.redirect : null),
    );
  } catch (cause) {
    error.value = reportError(cause);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <main class="login-page">
    <section class="login-art">
      <a class="brand" href="/login"><img src="/assets/logo.svg" alt="" /><span>MultiEndStack</span></a>
      <h1>让每个业务场景，<br />连接完整的可能。</h1>
      <p>从页面到数据，构建属于你的应用。</p>
      <img
        src="/assets/login-illustration.webp"
        alt="原创 MultiEndStack 层叠结构插画"
        width="960"
        height="720"
        fetchpriority="high"
        decoding="async"
      />
      <div class="login-copyright">© 2026 MultiEndStack · Apache-2.0</div>
    </section>
    <section class="login-form-region">
      <form class="login-form" @submit.prevent="submit">
        <div class="brand login-mobile-brand">
          <img src="/assets/logo.svg" alt="" /><span>MultiEndStack</span>
        </div>
        <h2>欢迎回来</h2>
        <p class="intro">登录你的工作空间，开始今天的工作。</p>
        <div v-if="error" class="notice error" role="alert">{{ error }}</div>
<label class="field"
          ><span>账号</span
          ><UiInput
            v-model="username"
            aria-label="账号"
            placeholder="请输入账号"
            autocomplete="username"
            :disabled="busy" /></label
        ><label class="field"
          ><span>密码</span
          ><UiInput
            v-model="password"
            aria-label="密码"
            type="password"
            placeholder="请输入密码"
            autocomplete="current-password"
            :disabled="busy"
        /></label>
        <div class="submit">
          <UiButton kind="primary" html-type="submit" :loading="busy" :disabled="busy">{{
            busy ? '正在登录…' : '登录'
          }}</UiButton>
        </div>
        <p class="login-foot">账号由系统管理员配置。如需重置密码，请联系你的管理员。</p>
      </form>
    </section>
  </main>
</template>
