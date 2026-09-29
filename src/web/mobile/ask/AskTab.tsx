// Ask Lumen, full screen: the assistant drawer S4 built for desktop, already edge-to-edge at phone widths
// (mobile.css's `.mobile-ask-scope` removes its desktop max-width cap). Closing returns to the Home tab.
import { useLocation } from 'wouter';
import { AssistantDrawer } from '../../assistant/AssistantDrawer';

export function AskTab() {
  const [, navigate] = useLocation();
  return <AssistantDrawer open onClose={() => navigate('/')} />;
}
