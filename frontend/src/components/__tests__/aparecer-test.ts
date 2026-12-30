import { motion } from '@/theme';

import { retrasoCorto } from '../aparecer';

// Una pantalla que ya está lista no puede tardar en verse: con los 600 ms del
// diseño más su retraso se sentía lenta.
test('la entrada conserva el orden y termina antes de 0,4 s', () => {
  const retrasos = [0, 60, 120, 300, 600].map(retrasoCorto);
  expect(retrasos).toEqual([...retrasos].sort((a, b) => a - b));
  expect(Math.max(...retrasos) + motion.entrada).toBeLessThan(400);
});
