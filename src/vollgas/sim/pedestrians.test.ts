import { describe, expect, it } from 'vitest';
import { nearestOnTrack, SIDE_ROADS, TRACK_PATH } from './track.ts';
import { cycleAt, junctionOffset, RING_WALK_LAT, RING_ZEBRA_BACK, createTrafficNetwork } from './traffic.ts';
import { createPedRoutes, isOnSidewalk, PedestrianSystem } from './pedestrians.ts';

const net = createTrafficNetwork();

describe('Fußgänger-Routen', () => {
  const routes = createPedRoutes(net);

  it('baut Runden an zwei Kreuzungen mit Zebra-Querungen plus Kai und Altstadt-Platz', () => {
    expect(routes.routes.length).toBe(6);
    const zebra = routes.routes.filter((r) => r.edges.some((e) => e.type === 'cross'));
    expect(zebra.length).toBe(4);
    for (const r of zebra) expect(r.edges.filter((e) => e.type === 'cross').length).toBe(2);
    expect(routes.routes.find((r) => r.id === 'district-hafen-quay')!.edges.every((e) => e.type === 'walk')).toBe(true);
    expect(routes.routes.find((r) => r.id === 'district-altstadt-markt')!.edges.every((e) => e.type === 'walk')).toBe(true);
    const side = routes.routes.find((r) => r.id === 'side-zebra-allee')!;
    const main = routes.routes.find((r) => r.id === 'main-zebra-0')!;
    expect(side.edges.filter((e) => e.type === 'cross').length).toBe(2);
    expect(main.edges.filter((e) => e.type === 'cross').length).toBe(2);
    for (const r of routes.routes) {
      // Geschlossene Runde: letzter Punkt -> erster Punkt ist die letzte Kante.
      for (let i = 0; i < r.points.length; i += 1) {
        const p = r.points[i]!;
        const q = r.points[(i + 1) % r.points.length]!;
        expect(r.edges[i]!.length).toBeCloseTo(Math.hypot(q.x - p.x, q.z - p.z), 5);
      }
    }
    // Hauptstraßen-Querung ist 2 × Gehwegmitte breit, Allee-Querung 2 × (halbe Breite + halber Gehweg).
    const mainRoute = routes.routes.find((r) => r.id === 'main-zebra-0')!;
    const mainCross = mainRoute.edges.find((e) => e.type === 'cross')!;
    expect(mainCross.length).toBeCloseTo(2 * RING_WALK_LAT, 3);
    const allee = SIDE_ROADS.find((r) => r.id === 'allee')!;
    const sideRoute = routes.routes.find((r) => r.id === 'side-zebra-allee')!;
    const sideCross = sideRoute.edges.find((e) => e.type === 'cross')!;
    expect(sideCross.length).toBeCloseTo(2 * (allee.halfWidth + allee.sidewalk / 2), 3);
  });
});

describe('Fußgänger-Zustandsautomat', () => {
  it('spawnt 18 Figuren auf Gehwegen, davon 3 am Kai und 3 am Altstadt-Brunnen', () => {
    const peds = new PedestrianSystem(net);
    expect(peds.peds.length).toBe(18);
    expect(peds.peds.filter((p) => p.routeId === 'district-hafen-quay').length).toBe(3);
    expect(peds.peds.filter((p) => p.routeId === 'district-altstadt-markt').length).toBe(3);
    for (const ped of peds.peds) {
      expect(ped.state).toBe('walking');
      expect(ped.route.edges[ped.edgeIndex]!.type).toBe('walk');
      expect(isOnSidewalk(ped.x, ped.z, ped.routeId)).toBe(true);
    }
  });

  it('läuft, wartet an Rot und quert nur bei Fußgänger-Grün', () => {
    const peds = new PedestrianSystem(net);
    const seen = new Set<string>();
    const crossed = new Set<number>();
    let lastState = new Map<number, string>();
    let crossingTicks = 0;
    let waitStartsAtCurb = 0;
    const zebraByJunction = new Map<number, number[]>();
    for (const j of net.junctions) {
      zebraByJunction.set(j.index, [j.s - (j.half + RING_ZEBRA_BACK), j.s + (j.half + RING_ZEBRA_BACK)]);
    }
    const trackLen = TRACK_PATH.length;
    const dt = 1 / 30;
    for (let i = 0; i < 30 * 130; i += 1) {
      const t = i * dt;
      peds.update(dt, t);
      for (const ped of peds.peds) {
        seen.add(ped.state);
        const prev = lastState.get(ped.id);
        const edge = ped.route.edges[ped.edgeIndex]!;

        if (ped.state === 'waiting' && prev !== 'waiting') {
          // Wer wartet, steht am Bordstein direkt vor dem Zebrastreifen.
          expect(edge.type).toBe('cross');
          expect(ped.edgeDist).toBe(0);
          const curb = ped.route.points[ped.edgeIndex]!;
          expect(Math.hypot(ped.x - curb.x, ped.z - curb.z)).toBeLessThan(0.01);
          waitStartsAtCurb += 1;
        }
        if (ped.state === 'crossing') {
          crossingTicks += 1;
          // Querung nur bei Fußgänger-Grün (Phase "pedGreen", in der ersten halben Sekunde gestartet).
          const cyc = cycleAt(t, junctionOffset(edge.junction));
          expect(cyc.ped).toBe(true);
          if (prev === 'waiting') expect(cyc.pedCanStart).toBe(true);
          // Auf dem Zebrastreifen: Hauptstraßen-Querung liegt an den Zebra-Bogenlängen.
          if (ped.routeId.startsWith('main-zebra')) {
            const hit = nearestOnTrack(ped.x, ped.z);
            const zebraS = zebraByJunction.get(edge.junction)!;
            const dZebra = Math.min(
              ...zebraS.map((z) => {
                const d = Math.abs(hit.s - ((z % trackLen) + trackLen) % trackLen);
                return Math.min(d, trackLen - d);
              }),
            );
            expect(dZebra).toBeLessThan(0.9);
            expect(Math.abs(hit.lateral)).toBeLessThanOrEqual(RING_WALK_LAT + 0.05);
          }
        } else if (ped.state === 'walking') {
          // Beim Laufen bleibt die Figur auf dem Gehweg.
          expect(isOnSidewalk(ped.x, ped.z, ped.routeId)).toBe(true);
        }
        if (ped.crossings > 0) crossed.add(ped.id);
        lastState.set(ped.id, ped.state);
      }
      for (const ped of peds.peds) lastState.set(ped.id, ped.state);
    }
    // Alle drei Zustände kommen vor.
    expect(seen.has('walking')).toBe(true);
    expect(seen.has('waiting')).toBe(true);
    expect(seen.has('crossing')).toBe(true);
    expect(crossingTicks).toBeGreaterThan(60);
    expect(waitStartsAtCurb).toBeGreaterThan(6);
    // Jede Figur hat in 130 Sekunden mindestens einmal die Straße überquert.
    expect(crossed.size).toBe(12);
    expect(peds.completedCrossings).toBeGreaterThanOrEqual(12);
  });

  it('Figuren laufen auf ihren Gehwegen und bleiben in ihrer Runde', () => {
    const peds = new PedestrianSystem(net);
    const dt = 1 / 30;
    for (let i = 0; i < 30 * 40; i += 1) peds.update(dt, i * dt);
    for (const ped of peds.peds) {
      // Jede Figur bleibt in der Nähe ihrer eigenen Kreuzung (kein Weglaufen in die Stadt).
      const startPoint = ped.route.points[0]!;
      const dist = Math.hypot(ped.x - startPoint.x, ped.z - startPoint.z);
      expect(dist).toBeLessThan(80);
      expect(Number.isFinite(ped.x) && Number.isFinite(ped.z) && Number.isFinite(ped.yaw)).toBe(true);
      if (ped.state === 'walking') expect(isOnSidewalk(ped.x, ped.z, ped.routeId)).toBe(true);
    }
  });
});
