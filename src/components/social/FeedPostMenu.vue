<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Ban, BookmarkPlus, Flag } from '@lucide/vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ReportSheet from '@/components/social/ReportSheet.vue'
import BlockConfirmSheet from '@/components/social/BlockConfirmSheet.vue'
import type { FeedPost } from '@/stores/feed'

/**
 * The ⋯ on someone else's workout, the same on its feed card and on its own
 * page: save its routine to your library, report it, or block its author.
 * Saving is the parent's, so each place can show the result where it is.
 */
const props = withDefaults(defineProps<{ post: FeedPost; open: boolean; canSave?: boolean }>(), {
  canSave: true,
})
const emit = defineEmits<{ close: []; save: []; blocked: [] }>()

const { t } = useI18n()

const reportOpen = ref(false)
const blockOpen = ref(false)
/** Captured when the menu opens — blocking removes the post from the store. */
const author = ref({ id: '', name: '' })

watch(
  () => props.open,
  (open) => {
    if (open) author.value = { id: props.post.posterId, name: props.post.posterName }
  },
  { immediate: true },
)

function openReport() {
  emit('close')
  reportOpen.value = true
}

function openBlock() {
  emit('close')
  reportOpen.value = false
  blockOpen.value = true
}
</script>

<template>
  <BottomSheet :open="open" :title="author.name" @close="emit('close')">
    <div class="sheet">
      <button
        v-if="canSave"
        type="button"
        class="sheet__row"
        data-test="menu-save"
        @click="emit('save')"
      >
        <BookmarkPlus :size="18" :stroke-width="2.25" />
        {{ t('social.copyRoutine.action') }}
      </button>
      <button type="button" class="sheet__row" @click="openReport">
        <Flag :size="18" :stroke-width="2.25" />
        {{ t('social.moderation.reportPost') }}
      </button>
      <button type="button" class="sheet__row sheet__row--danger" @click="openBlock">
        <Ban :size="18" :stroke-width="2.25" />
        {{ t('social.moderation.block') }}
      </button>
    </div>
  </BottomSheet>

  <ReportSheet
    :open="reportOpen"
    :user-id="author.id"
    :name="author.name"
    :session-id="post.sessionId"
    can-block
    @close="reportOpen = false"
    @block="openBlock"
  />

  <BlockConfirmSheet
    :open="blockOpen"
    :user-id="author.id"
    :name="author.name"
    @close="blockOpen = false"
    @blocked="emit('blocked')"
  />
</template>

<style scoped>
.sheet {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 4px 0 12px;
}

.sheet__row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 48px;
  padding: 0 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-background-soft);
  color: var(--color-heading);
  font-size: 13px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.sheet__row:active {
  background: var(--color-background-mute);
}

.sheet__row--danger {
  border-color: var(--color-danger);
  color: var(--color-danger);
}
</style>
