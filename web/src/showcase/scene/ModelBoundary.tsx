/* Готовая модель (машина, здание) не загрузилась — пропадает только она, а не вся 3D-сцена. */
import { Component, type ReactNode } from 'react';

export class ModelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: Error) {
    console.warn('Модель не загрузилась:', e.message);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
