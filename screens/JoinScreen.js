import React from 'react';
import { OutingWelcome } from '../components/coordination/OutingWelcome';

// An invitation link: purday.app/join/<token>
export default function JoinScreen({ route, navigation }) {
  return <OutingWelcome token={String(route.params?.token ?? '')} navigation={navigation} />;
}
