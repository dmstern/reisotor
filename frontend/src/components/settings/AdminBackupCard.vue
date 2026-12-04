<script setup lang="ts">
import { computed } from 'vue';
import Card from '../primitives/Card.vue';
import Button from '../primitives/Button.vue';
import Alert from '../primitives/Alert.vue';
import AppIcon from '../AppIcon.vue';
import SettingsCardHeader from './SettingsCardHeader.vue';
import { useBackupExport } from '../../composables/useBackupExport';
import { useBuildInfoStore } from '../../stores/buildInfo';
import { ACTION_ICONS } from '../../utils/actionIcons';
import { IconDatabase, IconDatabaseFilled } from '@tabler/icons-vue';
import type { IconDef } from '../../utils/icon';

const DATA_ICON: IconDef = {
  id: 'database',
  emoji: '🗄️',
  outline: IconDatabase,
  filled: IconDatabaseFilled,
};

const { exporting, exportError, exportBackup } = useBackupExport();
const buildInfoStore = useBuildInfoStore();

const backupDocsUrl = computed(() => {
  const baseUrl =
    buildInfoStore.buildInfo?.repoUrl?.trim() || 'https://github.com/dmstern/reisotor';
  return `${baseUrl}/blob/main/DEPLOYMENT.md#backup-einspielen-import`;
});
</script>

<template>
  <Card class="admin-card">
    <SettingsCardHeader title="Datensicherung" :icon="DATA_ICON" />
    <p class="hint">
      Vor einem Neu-Deployment mit neuen Features könnt ihr hier alle Daten (inklusive Datenbank und
      Datei-Anhängen) als ZIP-Datei sichern.
    </p>

    <div class="backup-actions">
      <Button variant="secondary" size="md" :loading="exporting" @click="exportBackup">
        <template v-if="exporting">Exportiere…</template>
        <template v-else>
          <AppIcon :icon="ACTION_ICONS.download" :size="16" group="actions" /> Backup exportieren
          (ZIP)
        </template>
      </Button>
    </div>

    <Alert
      v-if="exportError"
      variant="danger"
      size="sm"
      reportable
      :description="exportError"
      error-context="Datensicherung Export"
      class="hint error"
    />
    <Alert variant="info" size="sm" title="Wiederherstellung (Import)">
      Ein Backup kann nicht über die Weboberfläche eingespielt werden. Die Wiederherstellung
      (data.sqlite und uploads/) erfolgt manuell auf dem Server bei gestopptem Backend-Dienst –
      siehe
      <a :href="backupDocsUrl" target="_blank" rel="noopener noreferrer" class="backup-docs-link">
        Deployment-Dokumentation</a
      >.
    </Alert>
  </Card>
</template>

<style scoped>
.backup-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-sm);
  margin: 0 0 var(--space-lg);
}

.hint:last-child {
  margin-bottom: 0;
}

.hint :deep(.app-icon) {
  vertical-align: -2.5px;
}

.hint.error {
  color: var(--color-danger-dark);
}

.backup-docs-link {
  color: inherit;
  font-weight: var(--font-weight-semibold);
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
