import { festive } from '@xatu/ui';
import { Path } from 'react-native-svg';

/** A line of rice flour: soft at its edges, and not quite even, as it falls from the fingers. */
export function Powder({ d, width }: { d: string; width: number }) {
  const line = { d, fill: 'none', strokeLinecap: 'round', stroke: festive.cream } as const;
  return (
    <>
      <Path {...line} strokeWidth={width * 2.1} opacity={0.1} />
      <Path
        {...line}
        strokeWidth={width * 1.35}
        opacity={0.34}
        strokeDasharray={[0.08, 0.43].map((n) => n * width)}
      />
      <Path {...line} strokeWidth={width * 0.8} opacity={0.94} />
      <Path
        {...line}
        strokeWidth={width * 1.1}
        opacity={0.75}
        strokeDasharray={[0.03, 0.78, 0.07, 0.52].map((n) => n * width)}
      />
    </>
  );
}
