<script setup>
import { nextTick, ref } from 'vue'
import { Pencil, Plus, Trash2 } from 'lucide-vue-next'

const props = defineProps({
  rooms: { type: Array, required: true },
  assignedRooms: { type: Set, required: true },
  busy: { type: Boolean, default: false },
  addRoom: { type: Function, required: true },
  renameRoom: { type: Function, required: true },
  deleteRoom: { type: Function, required: true },
})

const name = ref('')
const editingRoom = ref(null)
const removingRoom = ref(null)
const error = ref('')
const nameInput = ref(null)

function resetForm() {
  name.value = ''
  editingRoom.value = null
  error.value = ''
}

async function startRename(room) {
  removingRoom.value = null
  editingRoom.value = room
  name.value = room
  error.value = ''
  await nextTick()
  nameInput.value?.focus()
}

async function saveRoom() {
  if (props.busy) return
  const nextName = name.value.trim()
  if (!nextName) {
    error.value = 'أدخل اسم الغرفة.'
    return
  }

  const duplicate = props.rooms.some(room => room !== editingRoom.value && room.toLowerCase() === nextName.toLowerCase())
  if (duplicate) {
    error.value = 'توجد غرفة بهذا الاسم بالفعل.'
    return
  }

  const previous = editingRoom.value
  const saved = previous === null ? await props.addRoom(nextName)
    : nextName === previous || await props.renameRoom(previous, nextName)
  if (saved) resetForm()
}

async function removeRoom(room) {
  if (props.busy || !await props.deleteRoom(room)) return
  if (editingRoom.value === room) resetForm()
  removingRoom.value = null
}
</script>

<template>
  <form class="room-form" @submit.prevent="saveRoom">
    <label>
      {{ editingRoom ? 'تعديل اسم الغرفة' : 'اسم الغرفة الجديدة' }}
      <input ref="nameInput" v-model="name" maxlength="100" placeholder="مثال: قاعة ٣٠١" :disabled="busy" required @input="error = ''" />
    </label>
    <div class="room-actions">
      <button type="submit" class="button primary" :disabled="busy">
        <Plus v-if="!editingRoom" :size="16" />{{ editingRoom ? 'حفظ الاسم' : 'إضافة غرفة' }}
      </button>
      <button v-if="editingRoom" type="button" class="button secondary" :disabled="busy" @click="resetForm">إلغاء</button>
    </div>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  </form>

  <p v-if="!rooms.length" class="rooms-empty">لا توجد غرف.</p>
  <ul v-else class="room-list" aria-label="الغرف المتاحة">
    <li v-for="room in rooms" :key="room">
      <div v-if="removingRoom === room" class="room-remove-confirm">
        <p>حذف غرفة «{{ room }}»؟</p>
        <p v-if="assignedRooms.has(room)" class="room-remove-hint">ستظهر الحلقات المرتبطة بها ضمن «بدون غرفة».</p>
        <div class="room-actions">
          <button type="button" class="button danger" :disabled="busy" @click="removeRoom(room)">حذف الغرفة</button>
          <button type="button" class="button secondary" :disabled="busy" @click="removingRoom = null">إلغاء</button>
        </div>
      </div>
      <div v-else class="room-list-row">
        <span>{{ room }}</span>
        <div class="room-actions">
          <button type="button" class="button secondary" :disabled="busy" :aria-label="`تعديل ${room}`" @click="startRename(room)"><Pencil :size="14" /> تعديل</button>
          <button type="button" class="button danger" :disabled="busy" :aria-label="`حذف ${room}`" @click="removingRoom = room"><Trash2 :size="14" /> حذف</button>
        </div>
      </div>
    </li>
  </ul>
</template>
