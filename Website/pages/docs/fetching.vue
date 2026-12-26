<template>
  <div style="line-height: 2rem">
    <h2 class="text-primary">
      {{ t("$vuetify.api.fetching.title") }}
    </h2>

    <div class="ma-2">
      {{ t("$vuetify.api.fetching.subtitle") }}

      <a href="https://youtube.com/watch?v=kxOuG8jMIgI" target="_blank"> kxOuG8jMIgI </a>
    </div>

    <h3 class="mt-6">{{ t("$vuetify.api.fetching.title2") }}</h3>
    <div class="ma-2">
      {{ t("$vuetify.api.fetching.url") }}
      <a :href="apiUrl + '/votes?videoId=kxOuG8jMIgI'" target="_blank" v-text="apiUrl + '/votes?videoId=kxOuG8jMIgI'" />
      <br />
      {{ t("$vuetify.api.fetching.method") }}
      <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/GET" target="_blank"> HTTP/GET </a>
    </div>
    <div class="mt-4 ml-2">
      {{ t("$vuetify.api.fetching.headers") }}
    </div>
    <div class="code px-4 py-2">
      Accept: text/html,application/xhtml+xml,application/xml;q=0.9<br />
      Pragma: no-cache<br />
      Cache-Control: no-cache<br />
      Connection: keep-alive
    </div>
    <div class="mt-4 ml-2">
      {{ t("$vuetify.api.fetching.response") }}
    </div>
    <div class="code px-4 py-2">
      {
      <br />
      &nbsp;"id": "kxOuG8jMIgI",<br />
      &nbsp;"dateCreated": "2022-04-09T21:44:20.5103Z",<br />
      &nbsp;"likes": 31885,<br />
      &nbsp;"archivedLikes": 30131,<br />
      &nbsp;"archivedDislikes": 547831,<br />
      &nbsp;"dislikes": 579721,<br />
      &nbsp;"rating": 1.2085329444119253,<br />
      &nbsp;"viewCount": 3762293,<br />
      &nbsp;"deleted": false<br />
      }
    </div>
    <div class="mt-4 ml-2">
      <code dir="ltr">archivedLikes, archivedDislikes</code>
      <br />
      {{ t("$vuetify.api.fetching.archivedCounts") }}
    </div>
    <br />
    <v-alert border="start" color="orange" variant="tonal" type="info" class="mb-0">
      <span>{{ t("$vuetify.api.fetching.error1") }}</span>
      <br />
      <span>{{ t("$vuetify.api.fetching.error2") }}</span>
    </v-alert>
  </div>
</template>

<script setup>
import { useLocale } from "vuetify";

const { t } = useLocale();
const apiUrl = useRuntimeConfig().public.apiUrl;
</script>

<style scoped>
.code {
  color: #aaa;
  background: #353535;
  border-radius: 0.5rem;
  font-family: monospace;
  line-height: 2rem;
}
</style>
