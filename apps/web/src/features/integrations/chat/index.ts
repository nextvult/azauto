// 9-modulning chat va qo'ng'iroq qismlari: `app/featureWiring.tsx` va `app/layout/featureSlots.tsx`
// lazy `import()` bilan oladi (F.3.1).
export { ComposerAi, type ComposerAiProps } from './ComposerAi';
export { MessageAssist, type MessageAssistProps } from './MessageAssist';
export { RingingPopup } from './RingingPopup';
export { ClientCall } from './ClientCall';
