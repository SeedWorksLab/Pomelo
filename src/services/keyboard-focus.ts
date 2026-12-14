export interface KeyboardFocusState {
  activeId: string | null;
  pendingBlurId: string | null;
}

export const emptyKeyboardFocus: KeyboardFocusState = { activeId: null, pendingBlurId: null };

export function focusField(state: KeyboardFocusState, id: string): KeyboardFocusState {
  return {
    activeId: id,
    pendingBlurId: state.pendingBlurId === id ? null : state.pendingBlurId,
  };
}

export function blurField(state: KeyboardFocusState, id: string): KeyboardFocusState {
  if (state.activeId !== id) return state;
  return { ...state, pendingBlurId: id };
}

export function settleBlur(state: KeyboardFocusState): { state: KeyboardFocusState; dismiss: boolean } {
  if (!state.pendingBlurId) return { state, dismiss: false };
  if (state.activeId === state.pendingBlurId) {
    return { state: emptyKeyboardFocus, dismiss: true };
  }
  return { state: { ...state, pendingBlurId: null }, dismiss: false };
}

export function releaseField(state: KeyboardFocusState, id: string): { state: KeyboardFocusState; dismiss: boolean } {
  if (state.activeId === id) return { state: emptyKeyboardFocus, dismiss: true };
  if (state.pendingBlurId === id) return { state: { ...state, pendingBlurId: null }, dismiss: false };
  return { state, dismiss: false };
}
