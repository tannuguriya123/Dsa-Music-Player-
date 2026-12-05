import { useEffect, useRef } from 'react';
import { Pressable, Text } from 'react-native';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

export default function GoogleSignInButton({
  clientId,
  onIdToken,
  onError,
  styles,
}: {
  clientId: string;
  onIdToken: (idToken: string) => void;
  onError: (message: string) => void;
  styles: {
    googleButton: object;
    googleIcon: object;
    googleButtonText: object;
    disabledOutline: object;
  };
}) {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId,
    scopes: ['openid', 'profile', 'email'],
  });
  const onIdTokenRef = useRef(onIdToken);
  const onErrorRef = useRef(onError);
  onIdTokenRef.current = onIdToken;
  onErrorRef.current = onError;

  useEffect(() => {
    if (response?.type === 'success') {
      const idToken = response.params.id_token;
      if (idToken) onIdTokenRef.current(idToken);
      else onErrorRef.current('Google did not return an ID token. Check your OAuth client configuration.');
    } else if (response?.type === 'error') {
      onErrorRef.current(response.error?.message || 'Google sign-in could not be completed.');
    }
  }, [response]);

  return (
    <Pressable
      disabled={!request}
      onPress={() => void promptAsync()}
      style={[styles.googleButton, !request && styles.disabledOutline]}
    >
      <Text style={styles.googleIcon}>G</Text>
      <Text style={styles.googleButtonText}>Continue with Google</Text>
    </Pressable>
  );
}
