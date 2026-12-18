<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import UserAvatar from '@/components/social/UserAvatar.vue'
import { RoomError, useRoomStore } from '@/stores/room'
import { usePartnersStore } from '@/stores/partners'
import { ROOM_MAX, isRoomFull, roomProgress } from '@/lib/partners'
import type { PartnerRoomRow } from '@/lib/supabase/database.types'

/**
 * Your partners' live group workouts, with a way in. One room is a full card
 * (who, the routine, how far along, how many of 8, Join); two or more become
 * one "Live now" card with a row per room, so it stays short however many
 * there are. The order is the caller's (see `orderRooms`).
 */
const props = defineProps<{
  rooms: PartnerRoomRow[]
  /** You're in a workout already: one at a time, so Join waits. */
  busy: boolean
}>()

const { t } = useI18n()
const router = useRouter()
const room = useRoomStore()
const partners = usePartnersStore()

const joiningId = ref<string | null>(null)
const errors = ref<Record<string, string>>({})

const views = computed(() =>
  props.rooms.map((r) => {
    const progress = roomProgress(r)
    const full = isRoomFull(r)
    const lobby = r.status === 'lobby'
    const [a = '', b = ''] = r.partner_names
    const others = r.partner_names.length - 2
    const kind = lobby ? 'starting' : 'training'
    const title =
      r.partner_names.length === 1
        ? t(`friends.rooms.${kind}One`, { a })
        : r.partner_names.length === 2
          ? t(`friends.rooms.${kind}Two`, { a, b })
          : t(`friends.rooms.${kind}Many`, { a, b, count: others })
    const state = lobby
      ? t('friends.rooms.waiting')
      : progress
        ? t('friends.rooms.exercise', progress)
        : t('friends.rooms.inProgress')
    const people = t('friends.rooms.people', {
      count: Math.min(r.member_count, ROOM_MAX),
      max: ROOM_MAX,
    })
    const minutes = r.started_at
      ? Math.max(0, Math.round((Date.now() - Date.parse(r.started_at)) / 60_000))
      : null
    return {
      room: r,
      title,
      state,
      people,
      progress,
      lobby,
      full,
      names:
        r.partner_names.slice(0, 2).join(', ') +
        (others > 0 ? ` ${t('friends.rooms.more', { count: others })}` : ''),
      started: minutes === null ? '' : t('friends.rooms.startedAgo', { count: minutes }, minutes),
      faces: r.partner_ids.slice(0, 3).map((id, i) => ({ id, name: r.partner_names[i] ?? '?' })),
    }
  }),
)

function label(view: (typeof views.value)[number]) {
  if (joiningId.value === view.room.id) return t('room.joining')
  if (view.full) return t('friends.rooms.full')
  if (props.busy)
    return props.rooms.length > 1 ? t('friends.rooms.join') : t('friends.rooms.finishYours')
  return view.lobby ? t('friends.rooms.joinBeforeStart') : t('friends.rooms.join')
}

async function join(target: PartnerRoomRow) {
  if (props.busy || joiningId.value || isRoomFull(target)) return
  joiningId.value = target.id
  errors.value = {}
  try {
    const joined = await room.join(target.code)
    router.push({ name: 'room-lobby', params: { id: joined.id } })
  } catch (e) {
    const code = e instanceof RoomError ? e.code : 'unknown'
    errors.value = { [target.id]: t(`room.errors.${code}`) }
    // Ended or filled up since the card was drawn: refresh, so it goes or says so.
    if (code === 'room_not_found' || code === 'room_full') void partners.loadRooms()
  } finally {
    joiningId.value = null
  }
}
</script>

<template>
  <!-- One room: the full card. -->
  <section v-if="views.length === 1" class="card" :class="{ 'card--wait': views[0]!.lobby }">
    <div class="card__head">
      <span class="pile">
        <UserAvatar
          v-for="face in views[0]!.faces"
          :key="face.id"
          :id="face.id"
          :name="face.name"
          :size="36"
        />
      </span>
      <span class="card__text">
        <span class="card__title">{{ views[0]!.title }}</span>
        <span class="card__meta">
          {{ views[0]!.room.routine_name }} · {{ views[0]!.state }} · {{ views[0]!.people }}
        </span>
      </span>
    </div>
    <span v-if="views[0]!.progress" class="bar" aria-hidden="true">
      <i :style="{ width: `${(views[0]!.progress.current / views[0]!.progress.total) * 100}%` }" />
    </span>
    <div class="card__foot">
      <span class="card__note">{{ views[0]!.lobby ? '' : views[0]!.started }}</span>
      <button
        type="button"
        class="join"
        :class="{ 'join--off': busy || views[0]!.full }"
        :disabled="busy || views[0]!.full || joiningId !== null"
        @click="join(views[0]!.room)"
      >
        {{ label(views[0]!) }}
      </button>
    </div>
    <p v-if="errors[views[0]!.room.id]" class="error" role="alert">
      {{ errors[views[0]!.room.id] }}
    </p>
  </section>

  <!-- Two or more: one card, a row per room. -->
  <section v-else-if="views.length > 1" class="card">
    <p class="live">
      <i class="live__dot" />{{ t('friends.rooms.liveNow', { count: views.length }) }}
    </p>
    <p v-if="busy" class="card__note">{{ t('friends.rooms.finishYoursNote') }}</p>
    <ul class="rows">
      <li v-for="view in views" :key="view.room.id" class="row">
        <span class="pile pile--small">
          <UserAvatar
            v-for="face in view.faces"
            :key="face.id"
            :id="face.id"
            :name="face.name"
            :size="28"
          />
        </span>
        <span class="row__text">
          <span class="row__title">{{ view.room.routine_name }} · {{ view.names }}</span>
          <span class="row__meta">{{ view.state }} · {{ view.people }}</span>
          <span v-if="errors[view.room.id]" class="error" role="alert">{{
            errors[view.room.id]
          }}</span>
        </span>
        <button
          type="button"
          class="join join--small"
          :class="{ 'join--off': busy || view.full }"
          :disabled="busy || view.full || joiningId !== null"
          @click="join(view.room)"
        >
          {{ label(view) }}
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
/* The live card: the accent's glow, the one loud thing on the tab while it lasts. */
.card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 20px;
  border: 1px solid color-mix(in srgb, var(--color-accent) 35%, transparent);
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--color-accent) 16%, var(--color-background-soft)),
    var(--color-background-soft)
  );
}

/* Not started yet: a quieter, dashed card that still says "now's the time". */
.card--wait {
  border-style: dashed;
  border-color: var(--color-border-hover);
  background: var(--color-background-soft);
}

.card__head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.pile {
  display: flex;
  flex-shrink: 0;
}

.pile > :not(:first-child) {
  margin-left: -10px;
}

.pile > * {
  box-shadow: 0 0 0 2px var(--color-background-soft);
  border-radius: 50%;
}

.card__text,
.row__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.card__title {
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--color-heading);
}

.card__meta,
.row__meta,
.card__note {
  font-size: 13px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}

.bar {
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--color-background-mute);
}

.bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-accent);
}

.card__foot {
  display: flex;
  align-items: center;
  gap: 12px;
}

.card__note {
  flex: 1;
  min-width: 0;
}

.join {
  flex-shrink: 0;
  min-height: 44px;
  padding: 0 18px;
  border: none;
  border-radius: 12px;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  color: var(--color-on-accent);
  background: var(--color-accent);
  cursor: pointer;
}

.join:active {
  transform: scale(0.98);
}

.join--off,
.join:disabled {
  color: var(--color-text);
  background: var(--color-background-mute);
  cursor: default;
  transform: none;
}

.join--small {
  min-height: 40px;
  padding: 0 14px;
  font-size: 13px;
}

.live {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
  color: var(--color-heading);
}

.live__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 25%, transparent);
}

.rows {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
}

.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid var(--color-border);
}

.row__title {
  font-size: 15px;
  font-weight: 700;
  color: var(--color-heading);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.error {
  font-size: 13px;
  color: var(--color-danger);
}
</style>
