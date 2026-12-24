import { describe, expect, it } from 'vitest';
import { floorLabel, stepFloor, useOfficeView } from './officeView';

describe('floorLabel', () => {
  it('names an open floor', () => {
    expect(floorLabel(2, 6, 3)).toBe('Floor 2');
    expect(floorLabel(3, 6, 3)).toBe('Floor 3');
  });

  it('says a floor is locked', () => {
    expect(floorLabel(4, 6, 3)).toBe('Floor 4 · locked');
  });

  it('names the roof, above the last floor', () => {
    expect(floorLabel(7, 6, 6)).toBe('Roof');
    expect(floorLabel(5, 4, 4)).toBe('Roof');
  });
});

describe('the tray after placing (#794)', () => {
  const reset = () => useOfficeView.setState({ floor: 1, roomId: 'r1', placing: null, moving: null, drawing: null, tray: null, trayBefore: null });

  it('comes back after placing stops', () => {
    reset();
    useOfficeView.getState().openTray('furnish');
    useOfficeView.getState().place('workstation');
    expect(useOfficeView.getState().tray).toBeNull();
    useOfficeView.getState().place(null);
    expect(useOfficeView.getState().tray).toBe('furnish');
    expect(useOfficeView.getState().trayBefore).toBeNull();
  });

  it('comes back after a stored piece is put down, but stays out while the next one follows', () => {
    reset();
    useOfficeView.getState().openTray('inventory');
    useOfficeView.getState().move({ roomId: null, furnitureId: 'a', turn: 0 });
    useOfficeView.getState().move({ roomId: null, furnitureId: 'b', turn: 0 });
    expect(useOfficeView.getState().tray).toBeNull();
    useOfficeView.getState().move(null);
    expect(useOfficeView.getState().tray).toBe('inventory');
  });

  it('does not open a tray that was not out, and does not come back when the floor changes', () => {
    reset();
    useOfficeView.getState().place('workstation');
    useOfficeView.getState().place(null);
    expect(useOfficeView.getState().tray).toBeNull();
    useOfficeView.getState().openTray('furnish');
    useOfficeView.getState().place('workstation');
    useOfficeView.getState().setFloor(2);
    useOfficeView.getState().place(null);
    expect(useOfficeView.getState().tray).toBeNull();
  });

  it('does not come back with no room selected', () => {
    reset();
    useOfficeView.getState().openTray('furnish');
    useOfficeView.getState().place('workstation');
    useOfficeView.setState({ roomId: null });
    useOfficeView.getState().place(null);
    expect(useOfficeView.getState().tray).toBeNull();
  });
});

describe('stepFloor', () => {
  it('goes one floor up or down, through locked floors', () => {
    expect(stepFloor(1, 1, 6)).toBe(2);
    expect(stepFloor(3, 1, 6)).toBe(4);
    expect(stepFloor(4, -1, 6)).toBe(3);
  });

  it('stops at floor 1 and at the roof', () => {
    expect(stepFloor(1, -1, 6)).toBe(1);
    expect(stepFloor(7, 1, 6)).toBe(7);
    expect(stepFloor(6, 1, 6)).toBe(7);
  });

  it('works for a building of four floors', () => {
    expect(stepFloor(4, 1, 4)).toBe(5);
    expect(stepFloor(5, 1, 4)).toBe(5);
    expect(stepFloor(5, -1, 4)).toBe(4);
  });
});
