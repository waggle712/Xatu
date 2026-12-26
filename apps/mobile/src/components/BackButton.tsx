import { View } from 'react-native';
import { BackIcon } from './varor';

/** The back arrow on its own, lined up with the page's left edge. */
export function BackButton() {
  return (
    <View style={{ marginLeft: -12, alignSelf: 'flex-start' }}>
      <BackIcon />
    </View>
  );
}
