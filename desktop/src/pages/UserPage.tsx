import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { StudioRouteState } from '../components/ui/StudioRouteState';
import { IdentityHub } from '../components/user/IdentityHub';
import { USER_PAGE_KEYFRAMES } from '../components/user/keyframes';
import { TabDock, type TabId } from '../components/user/TabDock';
import {
  UserConnectionsTab,
  UserLikesTab,
  UserPlaylistsTab,
  UserPopularTab,
  UserTracksTab,
} from '../components/user/UserTabs';
import { useMyPlaylists, useUser, useUserWebProfiles } from '../lib/hooks';
import { useAuthStore } from '../stores/auth';

export function UserPage() {
  const { urn } = useParams<{ urn: string }>();
  const { t } = useTranslation();
  const currentUser = useAuthStore((s) => s.user);

  const [pickedTab, setActiveTab] = useState<TabId | null>(null);
  // Another profile starts on its own default tab.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the profile changes
  useEffect(() => setActiveTab(null), [urn]);

  const { data: user, isLoading: userLoading, refetch } = useUser(urn);
  const { data: webProfiles } = useUserWebProfiles(urn);

  const isOwnProfile = !!user && currentUser?.urn === user.urn;
  const hasTracks = !!user?.track_count;
  // SoundCloud's playlist_count is public playlists only; your own private ones are listed too.
  const { playlists: myPlaylists } = useMyPlaylists(50);
  const playlistCount = isOwnProfile ? myPlaylists.length : user?.playlist_count;
  // No uploads (most listeners, your own profile too): open on the likes instead of an empty tab.
  const activeTab: TabId = pickedTab ?? (hasTracks ? 'popular' : 'likes');

  const tabs = useMemo(() => {
    if (!user) return [] as const;
    // Empty tabs are hidden.
    return [
      ...(hasTracks
        ? [
            { id: 'popular' as const, label: t('user.popular'), count: undefined },
            { id: 'tracks' as const, label: t('user.tracks'), count: user.track_count },
          ]
        : []),
      ...(playlistCount
        ? [{ id: 'playlists' as const, label: t('user.playlists'), count: playlistCount }]
        : []),
      { id: 'likes' as const, label: t('user.likes'), count: user.public_favorites_count },
      { id: 'followers' as const, label: t('user.followers'), count: user.followers_count },
      { id: 'following' as const, label: t('user.following'), count: user.followings_count },
    ];
  }, [user, t, hasTracks, playlistCount]);

  if (userLoading) return <StudioRouteState pending />;
  if (!user) return <StudioRouteState retry={() => void refetch()} />;

  return (
    <>
      <style>{USER_PAGE_KEYFRAMES}</style>
      <div className="relative w-full min-h-screen">
        <div
          className="studio-page studio-user relative z-10 w-full pb-20"
          style={{ isolation: 'isolate' }}
        >
          <IdentityHub user={user} webProfiles={webProfiles} isOwnProfile={isOwnProfile} />

          <div className="studio-identity-tabset">
            <TabDock
              tabs={tabs}
              active={activeTab}
              onChange={setActiveTab}
              scope="profile"
              label={t('routeState.sections')}
            />
          </div>

          <div
            id="profile-panel"
            role="tabpanel"
            tabIndex={0}
            aria-labelledby={`profile-tab-${activeTab}`}
          >
            {activeTab === 'popular' && <UserPopularTab urn={urn!} />}
            {activeTab === 'tracks' && <UserTracksTab urn={urn!} />}
            {activeTab === 'playlists' && <UserPlaylistsTab urn={urn!} />}
            {activeTab === 'likes' && <UserLikesTab urn={urn!} />}
            {activeTab === 'followers' && <UserConnectionsTab urn={urn!} mode="followers" />}
            {activeTab === 'following' && <UserConnectionsTab urn={urn!} mode="followings" />}
          </div>
        </div>
      </div>
    </>
  );
}
