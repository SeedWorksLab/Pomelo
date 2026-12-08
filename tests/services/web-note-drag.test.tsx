/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { WebNoteDrag } from '../../src/components/web-note-drag.web';

function pointer(target: Element, type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true } });
  target.dispatchEvent(event);
}

it('follows a mouse immediately, suppresses opening, and waits for the saved drop', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let finish!: () => void;
  const onDrop = jest.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
  const onOpen = jest.fn();
  const onHover = jest.fn();
  await act(async () => {
    root.render(<WebNoteDrag onDrop={onDrop} onHover={onHover} onCancel={jest.fn()}><div onClick={onOpen}>Note</div></WebNoteDrag>);
  });
  const wrapper = host.firstElementChild as HTMLDivElement;
  wrapper.setPointerCapture = jest.fn();
  await act(async () => {
    pointer(wrapper, 'pointerdown', 20, 30);
    pointer(wrapper, 'pointermove', 100, 120);
  });
  expect(document.querySelector('[aria-hidden]')).not.toBeNull();
  expect(wrapper.setPointerCapture).toHaveBeenCalledWith(1);
  expect(onHover).toHaveBeenLastCalledWith(100, 120);
  expect(onDrop).not.toHaveBeenCalled();
  await act(async () => {
    pointer(wrapper, 'pointerup', 100, 120);
    wrapper.firstElementChild?.firstElementChild?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  expect(onOpen).not.toHaveBeenCalled();
  expect(onDrop).toHaveBeenCalledWith(100, 120);
  expect(document.querySelector('[aria-hidden]')).not.toBeNull();
  await act(async () => { finish(); });
  expect(document.querySelector('[aria-hidden]')).toBeNull();
  const options = document.createElement('button');
  options.id = 'note-actions-after-drag';
  const onOptions = jest.fn();
  options.addEventListener('click', onOptions);
  wrapper.append(options);
  await act(async () => {
    pointer(options, 'pointerdown', 20, 30);
    pointer(options, 'pointerup', 20, 30);
    options.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  expect(onOptions).toHaveBeenCalledTimes(1);
  options.remove();

  await act(async () => {
    pointer(wrapper, 'pointerdown', 20, 30);
    pointer(wrapper, 'pointerup', 20, 30);
    wrapper.firstElementChild?.firstElementChild?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  expect(onOpen).toHaveBeenCalledTimes(1);
  await act(async () => { root.unmount(); });
  host.remove();
});

it('ignores menu gestures and cancels without reordering', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const onDrop = jest.fn(async () => {});
  const onHover = jest.fn();
  const onCancel = jest.fn();
  await act(async () => {
    root.render(<WebNoteDrag onDrop={onDrop} onHover={onHover} onCancel={onCancel}><button id="note-actions-test">Options</button></WebNoteDrag>);
  });
  const wrapper = host.firstElementChild as HTMLDivElement;
  wrapper.setPointerCapture = jest.fn();
  await act(async () => {
    pointer(host.querySelector('button')!, 'pointerdown', 10, 10);
    pointer(wrapper, 'pointermove', 100, 100);
    pointer(wrapper, 'pointerup', 100, 100);
  });
  expect(onDrop).not.toHaveBeenCalled();
  expect(onHover).not.toHaveBeenCalled();
  await act(async () => {
    pointer(wrapper, 'pointerdown', 10, 10);
    pointer(wrapper, 'pointermove', 100, 100);
    pointer(wrapper, 'pointercancel', 100, 100);
  });
  expect(document.querySelector('[aria-hidden]')).toBeNull();
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onDrop).not.toHaveBeenCalled();
  await act(async () => { root.unmount(); });
  host.remove();
});
