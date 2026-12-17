/* Паркинги ЖК в сцене и интерфейсе: у ЖК с очередями их несколько, режим «Паркинг» работает с выбранным. */
import { useMemo } from 'react';
import { findParking, findParkings, type ParkingSite } from '../lib/parking';
import { useShowcase } from './store';

/** Все подземные паркинги активного ЖК. */
export function useParkingSites(): ParkingSite[] {
  const buildings = useShowcase((s) => s.buildings);
  return useMemo(() => findParkings(buildings), [buildings]);
}

/** Выбранный паркинг (по умолчанию — первый) или null. */
export function useParkingSite(): ParkingSite | null {
  const buildings = useShowcase((s) => s.buildings);
  const id = useShowcase((s) => s.parkingBuildingId);
  return useMemo(() => findParking(buildings, id), [buildings, id]);
}
