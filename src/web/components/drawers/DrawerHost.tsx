// Mounts the detail drawer for the selected house object or device card.
import type { SimSlowState, SimSnapshot } from '../../../shared/contract';
import { drawerKindOf, useDrawer } from './drawerStore';
import { GridDrawer, PvDrawer } from './EnergyDrawers';
import { HomeDrawer } from './HomeDrawer';
import { BatteryDrawer, EvDrawer } from './StorageDrawers';

export function DrawerHost({ snap, slow }: { snap: SimSnapshot; slow: SimSlowState }) {
  const objectId = useDrawer((s) => s.objectId);
  const close = useDrawer((s) => s.close);
  if (!objectId) return null;
  const { kind, focus } = drawerKindOf(objectId);
  switch (kind) {
    case 'pv':
      return <PvDrawer snap={snap} slow={slow} onClose={close} />;
    case 'battery':
      return <BatteryDrawer snap={snap} slow={slow} onClose={close} />;
    case 'ev':
      return <EvDrawer snap={snap} slow={slow} onClose={close} />;
    case 'grid':
      return <GridDrawer snap={snap} slow={slow} onClose={close} />;
    case 'home':
      return <HomeDrawer snap={snap} slow={slow} focus={focus} onClose={close} />;
  }
}
