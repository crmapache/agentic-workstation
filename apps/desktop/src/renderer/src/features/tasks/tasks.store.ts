import { create } from 'zustand'

import type { TaskWriting } from '@shared/task-author'

import type { TasksTab, TaskEditing, TasksNotice } from './tasks.types'

type TasksStore = {
  tab: TasksTab
  /** Окно правки задания: новое (null), правка (id) или закрыто (undefined). */
  editing: TaskEditing
  /**
   * Отказ письма ИИ, открытый в окне нового задания (Edit на плашке, ADR 0213): его слова, форма и
   * причина. У пустого нового и у правки - null.
   */
  seed: TaskWriting | null
  /** Почему действие не прошло - в углу окна, пока не закроют. */
  notice: TasksNotice | null
  setTab: (tab: TasksTab) => void
  edit: (taskId: string | null) => void
  /** Открыть отказ письма ИИ окном нового задания: переписать слова или заполнить руками. */
  rewrite: (writing: TaskWriting) => void
  closeEditor: () => void
  fail: (code: string) => void
  dismissNotice: () => void
}

/**
 * Интерфейсное состояние вида заданий (ADR 0069): вкладка, окно правки (с отказом письма ИИ, если
 * его открыли по Edit), отказ. Открытый прогон -
 * в state (task-run.store): его открывают и из уведомлений.
 */
export const useTasksStore = create<TasksStore>()((set) => ({
  tab: 'tasks',
  editing: undefined,
  seed: null,
  notice: null,
  setTab: (tab) => set({ tab }),
  edit: (taskId) => set({ editing: taskId, seed: null }),
  rewrite: (writing) => set({ editing: null, seed: writing }),
  closeEditor: () => set({ editing: undefined, seed: null }),
  fail: (code) => set({ notice: { code } }),
  dismissNotice: () => set({ notice: null }),
}))
