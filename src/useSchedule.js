import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { demoSessions, exampleRoomUrl, predefinedRooms, roomUrl } from './calendar.js'
import { cloudConfigured, importSchedule, readSchedule, supabase } from './cloudSchedule.js'

const storageKey = 'mawed-schedule-v2'
const emptySchedule = { rooms: [], sessions: [] }

function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null')
  } catch {
    return null
  }
}

function localSchedule() {
  const stored = readStored(storageKey)
  if (Array.isArray(stored?.sessions) && Array.isArray(stored.rooms)) return stored

  const legacy = readStored('mawed-sessions-v1')
  if (!Array.isArray(legacy)) return null
  const sessions = legacy.map(session => session.demo && !roomUrl(session.link) ? { ...session, link: exampleRoomUrl } : session)
  const savedRooms = sessions.map(session => session.room).filter(Boolean)
  return { sessions, rooms: [...new Set([...Object.values(predefinedRooms), ...savedRooms])] }
}

function loadMessage(error) {
  if (error.code === '42501') return 'هذا الحساب لا يملك صلاحية الوصول إلى الجدول.'
  if (error.code === 'PGRST202') return 'أكمل إعداد قاعدة بيانات موعد في Supabase.'
  return 'تعذّر تحميل الجدول المشترك. حاول التحديث مرة أخرى.'
}

function writeMessage(error) {
  if (error.code === 'P0001') return 'يجب أن يكون الجدول المشترك فارغًا لاستيراد البيانات المحلية.'
  if (error.code === '23505') return 'يوجد سجل بهذا الاسم بالفعل.'
  if (error.code === '23503' || error.code === 'PGRST116') return 'تغيّر هذا السجل. حدّث الجدول وحاول مرة أخرى.'
  if (error.code === '42501') return 'هذا الحساب لا يملك صلاحية حفظ التغييرات.'
  return 'تعذّر حفظ التغييرات في الجدول المشترك. حاول مرة أخرى.'
}

export function useSchedule(firstDay) {
  const local = localSchedule()
  const schedule = ref(cloudConfigured ? emptySchedule : local ?? {
    rooms: Object.values(predefinedRooms), sessions: demoSessions(firstDay),
  })
  const storageError = ref(false)
  const configurationError = cloudConfigured && !supabase
  const user = ref(null)
  const authReady = ref(false)
  const authBusy = ref(false)
  const authError = ref('')
  const ready = ref(!cloudConfigured)
  const refreshing = ref(false)
  const saving = ref(false)
  const busy = computed(() => refreshing.value || saving.value)
  const loadError = ref('')
  const writeError = ref('')
  const canImport = computed(() => ready.value && Boolean(user.value && (local?.rooms.length || local?.sessions.length))
    && !schedule.value.rooms.length && !schedule.value.sessions.length)
  let subscription
  let loadTimer
  let accountVersion = 0

  if (!cloudConfigured) {
    watch(schedule, value => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(value))
        storageError.value = false
      } catch {
        storageError.value = true
      }
    }, { immediate: true })
  }

  function authChanged(_event, session) {
    const account = session?.user ?? null
    if (authReady.value && account?.id === user.value?.id) return
    authReady.value = true
    user.value = account
    accountVersion++
    ready.value = false
    refreshing.value = false
    schedule.value = emptySchedule
    loadError.value = ''
    writeError.value = ''
    clearTimeout(loadTimer)
    if (account) loadTimer = window.setTimeout(refresh, 0)
  }

  async function refresh() {
    if (!user.value || refreshing.value) return false
    const version = accountVersion
    refreshing.value = true
    loadError.value = ''

    try {
      const updated = await readSchedule()
      if (version !== accountVersion) return false
      schedule.value = updated
      ready.value = true
      return true
    } catch (error) {
      if (version === accountVersion) {
        loadError.value = loadMessage(error)
        if (error.code === '42501') {
          schedule.value = emptySchedule
          ready.value = false
        }
      }
      return false
    } finally {
      if (version === accountVersion) refreshing.value = false
    }
  }

  function refreshOnFocus() {
    if (!busy.value) refresh()
  }

  onMounted(() => {
    if (!supabase) return
    subscription = supabase.auth.onAuthStateChange(authChanged).data.subscription
    window.addEventListener('focus', refreshOnFocus)
  })

  onUnmounted(() => {
    accountVersion++
    subscription?.unsubscribe()
    clearTimeout(loadTimer)
    window.removeEventListener('focus', refreshOnFocus)
  })

  async function authenticate(request, message) {
    if (authBusy.value) return false
    authBusy.value = true
    authError.value = ''
    try {
      const { error } = await request()
      if (error) throw error
      return true
    } catch {
      authError.value = message
      return false
    } finally {
      authBusy.value = false
    }
  }

  function signIn(email, password) {
    return authenticate(() => supabase.auth.signInWithPassword({ email, password }), 'تعذّر تسجيل الدخول. تحقق من بياناتك وحاول مرة أخرى.')
  }

  function signOut() {
    return authenticate(() => supabase.auth.signOut({ scope: 'local' }), 'تعذّر تسجيل الخروج. حاول مرة أخرى.')
  }

  async function applyChange(updateLocal, writeRemote) {
    if (!cloudConfigured) {
      schedule.value = updateLocal(schedule.value)
      return true
    }
    if (!ready.value || busy.value || !user.value) return false

    const version = accountVersion
    saving.value = true
    writeError.value = ''
    try {
      await writeRemote(schedule.value)
      if (version !== accountVersion) return false
      const reloaded = await refresh()
      if (version !== accountVersion) return false
      if (!reloaded) ready.value = false
      return true
    } catch (error) {
      if (version === accountVersion) writeError.value = writeMessage(error)
      return false
    } finally {
      saving.value = false
    }
  }

  function importLocal() {
    return canImport.value && applyChange(null, () => importSchedule(local))
  }

  return {
    schedule, storageError, cloudConfigured, configurationError, user, authReady, authBusy, authError,
    ready, busy, saving, loadError, writeError, canImport, signIn, signOut, refresh, applyChange, importLocal,
  }
}
