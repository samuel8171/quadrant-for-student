import { useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import { MAX_EVENT_PHOTOS, type QuadrantEvent } from '../../../../shared/types'
import type { FullscreenOrigin } from '../../components/glass/FullscreenMorph'
import { forgetPhotoUrl, newPhotoId, putPhoto, removePhoto } from '../../lib/photoStore'
import type { ViewState } from '../../lib/quadrantMath'
import { useAppStore } from '../../state/appStore'

interface UseQuadrantPhotosParams {
  events: QuadrantEvent[]
  eventsRef: MutableRefObject<QuadrantEvent[]>
  viewRef: MutableRefObject<ViewState>
  updateEvent: (id: string, patch: Partial<QuadrantEvent>, view: ViewState) => void
  setSelectedId: Dispatch<SetStateAction<string | null>>
  setViewer: Dispatch<
    SetStateAction<{ eventId: string; index: number; origin: FullscreenOrigin } | null>
  >
}

export function useQuadrantPhotos({
  events,
  eventsRef,
  viewRef,
  updateEvent,
  setSelectedId,
  setViewer
}: UseQuadrantPhotosParams) {
  const [photosOpen, setPhotosOpen] = useState<Set<string>>(() => new Set())
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoFailedId, setPhotoFailedId] = useState<string | null>(null)
  const photoProcessingRef = useRef(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const photoTargetRef = useRef<string | null>(null)

  const startAddPhoto = (eventId: string): void => {
    const input = fileInputRef.current
    if (!input || photoProcessingRef.current) return
    photoTargetRef.current = eventId
    setPhotoFailedId(null)
    input.value = ''
    input.click()
  }

  const onPickPhotos = async (fileList: FileList | null): Promise<void> => {
    const eventId = photoTargetRef.current
    photoTargetRef.current = null
    if (!eventId || !fileList || fileList.length === 0 || photoProcessingRef.current) return

    const event = eventsRef.current.find((e) => e.id === eventId)
    if (!event) return
    const existing = event.photos ?? []
    const room = MAX_EVENT_PHOTOS - existing.length
    if (room <= 0) return

    photoProcessingRef.current = true
    setPhotoBusy(true)
    const added: string[] = []
    try {
      const { compressPhoto } = await import('../../lib/photoCompress')
      for (const file of Array.from(fileList).slice(0, room)) {
        if (!file.type.startsWith('image/')) continue
        const { blob } = await compressPhoto(file)
        const id = newPhotoId()
        await putPhoto(id, blob)
        added.push(id)
      }
      if (added.length === 0) {
        setPhotoFailedId(eventId)
        return
      }
      const target = useAppStore.getState().data.events.find((e) => e.id === eventId)
      if (!target) {
        await Promise.all(added.map((id) => removePhoto(id)))
        return
      }
      const latest = target.photos ?? []
      const available = Math.max(0, MAX_EVENT_PHOTOS - latest.length)
      const accepted = added.slice(0, available)
      if (accepted.length > 0) {
        updateEvent(eventId, { photos: [...latest, ...accepted] }, viewRef.current)
        setPhotosOpen((prev) => new Set(prev).add(eventId))
        setSelectedId(eventId)
      }
      await Promise.all(added.slice(available).map((id) => removePhoto(id)))
    } catch {
      await Promise.all(added.map((id) => removePhoto(id)))
      setPhotoFailedId(eventId)
    } finally {
      photoProcessingRef.current = false
      setPhotoBusy(false)
    }
  }

  const removeEventPhoto = async (eventId: string, id: string): Promise<void> => {
    const event = useAppStore.getState().data.events.find((e) => e.id === eventId)
    const photos = event?.photos ?? []
    if (!photos.includes(id)) return
    const remaining = photos.filter((photoId) => photoId !== id)
    updateEvent(eventId, { photos: remaining.length > 0 ? remaining : undefined }, viewRef.current)
    forgetPhotoUrl(id)
    await removePhoto(id)

    setViewer((prev) => {
      if (!prev || prev.eventId !== eventId) return prev
      if (remaining.length === 0) return null
      return { ...prev, index: Math.min(prev.index, remaining.length - 1) }
    })
  }

  const togglePhotos = (eventId: string): void => {
    setPhotosOpen((prev) => {
      const next = new Set(prev)
      if (next.has(eventId)) next.delete(eventId)
      else next.add(eventId)
      return next
    })
  }

  const canAddPhotoTo = (eventId?: string): boolean => {
    if (!eventId || photoBusy) return false
    const target = events.find((e) => e.id === eventId)
    if (!target) return false
    return (target.photos?.length ?? 0) < MAX_EVENT_PHOTOS
  }

  return {
    fileInputRef,
    photosOpen,
    photoBusy,
    photoFailedId,
    startAddPhoto,
    onPickPhotos,
    removeEventPhoto,
    togglePhotos,
    canAddPhotoTo
  }
}
