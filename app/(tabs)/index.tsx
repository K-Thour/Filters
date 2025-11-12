// CameraFiltersExpo.tsx
import { ResizeMode, Video } from "expo-av";
import {
  CameraType,
  CameraView,
  useCameraPermissions,
} from "expo-camera";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

type FilterKey = "none" | "sepia" | "bw" | "warm" | "cool" | "vivid";

type CaptureMode = "photo" | "boomerang" | "video";

const CAPTURE_MODES: { key: CaptureMode; label: string }[] = [
  { key: "photo", label: "Photo" },
  { key: "boomerang", label: "Boom" },
  { key: "video", label: "Video" },
];

const BOOMERANG_DURATION_MS = 1400;

const FILTERS: { key: FilterKey; label: string; overlayStyle: object }[] = [
  { key: "none", label: "Normal", overlayStyle: {} },
  { key: "vivid", label: "Vivid", overlayStyle: { backgroundColor: "rgba(255,140,30,0.06)" } },
  { key: "bw", label: "B&W", overlayStyle: { backgroundColor: "rgba(0,0,0,0.28)" } },
  { key: "sepia", label: "Sepia", overlayStyle: { backgroundColor: "rgba(112,66,20,0.16)" } },
  { key: "cool", label: "Cool", overlayStyle: { backgroundColor: "rgba(100,160,255,0.06)" } },
  { key: "warm", label: "Warm", overlayStyle: { backgroundColor: "rgba(255,160,70,0.06)" } },
];

export default function CameraFiltersExpo() {
  // CAMERA & PERMISSION
  const [permission, requestPermission] = useCameraPermissions();
  const [mediaPermission, setMediaPermission] = useState<boolean | null>(null);
  const [cameraType, setCameraType] = useState<CameraType>('back');
  const cameraRef = useRef<CameraView>(null);

  // RECORDING / PLAYBACK / PHOTOS
  const [isRecording, setIsRecording] = useState(false);
  const [recordedUri, setRecordedUri] = useState<string | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [allPhotos, setAllPhotos] = useState<string[]>([]); // Gallery of all captured photos
  const [showGallery, setShowGallery] = useState(false);
  const videoRef = useRef<Video | null>(null);
  const recordTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingPromiseRef = useRef<Promise<{ uri: string } | undefined> | null>(null);
  const [isPlayingForward, setIsPlayingForward] = useState(true);
  const playbackIntervalRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [captureMode, setCaptureMode] = useState<CaptureMode>('photo');
  const [isBoomerangClip, setIsBoomerangClip] = useState(false);
  const pressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPressRef = useRef(false);

  // UI state
  const [filterIndex, setFilterIndex] = useState(0);
  const [gridOn, setGridOn] = useState(false);
  const [captionText, setCaptionText] = useState("Aa");
  const [loading, setLoading] = useState(false);

  // gesture pan responder for swipe filters
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_evt, gestureState) => {
        // only respond to horizontal swipes
        return Math.abs(gestureState.dx) > Math.abs(gestureState.dy) && Math.abs(gestureState.dx) > 8;
      },
      onPanResponderRelease: (_evt, gestureState) => {
        if (gestureState.dx < -20) {
          // swiped left -> next filter
          nextFilter();
        } else if (gestureState.dx > 20) {
          prevFilter();
        }
      },
    })
  ).current;

  useEffect(() => {
    (async () => {
      if (!permission?.granted) {
        await requestPermission();
      }
      const media = await MediaLibrary.requestPermissionsAsync();
      setMediaPermission(media.granted);
    })();
  }, [permission, requestPermission]);

  // helper: next / previous filter
  const nextFilter = () => setFilterIndex((i) => (i + 1) % FILTERS.length);
  const prevFilter = () => setFilterIndex((i) => (i - 1 + FILTERS.length) % FILTERS.length);

  // Take photo function
  const takePicture = async () => {
    if (captureMode !== 'photo') return;
    // Don't take photo if it was a long press (video recording)
    if (isLongPressRef.current || isRecording) {
      return;
    }

    if (!cameraRef.current) {
      Alert.alert("Error", "Camera not ready");
      return;
    }

    try {
      setLoading(true);
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        base64: false,
      });

      if (photo && photo.uri) {
        setIsBoomerangClip(false);
        setCapturedPhoto(photo.uri);
        setRecordedUri(null); // Clear any video
        // Add to gallery
        setAllPhotos((prev) => [photo.uri, ...prev]);
      } else {
        Alert.alert("Error", "Failed to capture photo");
      }
    } catch (err) {
      console.warn("Photo capture error", err);
      Alert.alert("Error", "Failed to take picture. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const captureBoomerang = async () => {
    if (!cameraRef.current || isRecording) return;

    setIsBoomerangClip(true);
    setCapturedPhoto(null);
    setRecordedUri(null);

    setIsRecording(true);
    try {
      const promise = cameraRef.current.recordAsync();
      recordingPromiseRef.current = promise;

      recordTimeoutRef.current = setTimeout(async () => {
        try {
          await cameraRef.current?.stopRecording?.();
        } catch (err) {
          console.warn("Boomerang auto-stop error", err);
        }
      }, BOOMERANG_DURATION_MS);

      const result = await promise;
      if (result && result.uri) {
        setRecordedUri(result.uri);
      } else {
        Alert.alert("Error", "Could not create boomerang. Please try again.");
        setIsBoomerangClip(false);
      }
    } catch (err) {
      console.warn("captureBoomerang error", err);
      Alert.alert("Error", "Failed to capture boomerang. Please try again.");
      setIsBoomerangClip(false);
    } finally {
      if (recordTimeoutRef.current) {
        clearTimeout(recordTimeoutRef.current);
        recordTimeoutRef.current = null;
      }
      recordingPromiseRef.current = null;
      setIsRecording(false);
    }
  };

  // Boomerang recording function
  const startRecordingAlternative = async () => {
    if (!cameraRef.current || isRecording) return;
    setIsBoomerangClip(false);
    setCapturedPhoto(null);
    setIsRecording(true);
    
    // Clear any existing recorded video
    setRecordedUri(null);
    setIsPlayingForward(true);
    
    try {
      // Start recording and store the promise
      const promise = cameraRef.current.recordAsync();
      recordingPromiseRef.current = promise;
      
      // Auto-stop at 3 seconds (max boomerang length)
      recordTimeoutRef.current = setTimeout(async () => {
        try {
          await cameraRef.current?.stopRecording();
        } catch (err) {
          console.warn("Auto-stop recording error", err);
        }
      }, 3000);

      // Wait for recording to complete (when stopRecording is called)
      const result = await promise;
      
      if (result && result.uri) {
        setRecordedUri(result.uri);
      } else {
        console.warn("Recording completed but no URI returned");
      }
    } catch (err) {
      console.warn("Recording error", err);
      Alert.alert("Recording Error", "Failed to record video. Please try again.");
    } finally {
      if (recordTimeoutRef.current) {
        clearTimeout(recordTimeoutRef.current);
        recordTimeoutRef.current = null;
      }
      recordingPromiseRef.current = null;
      setIsRecording(false);
    }
  };

  // We'll use the robust wrapper in UI handlers below.

  const handlePressIn = () => {
    if (captureMode !== 'video') {
      return;
    }
    isLongPressRef.current = false;
    // Start a timer - if held for more than 200ms, it's a video recording
    pressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      // Start recording
      startRecordingAlternative();
    }, 200);
  };

  const handlePressOut = () => {
    if (captureMode !== 'video') {
      return;
    }
    // Clear the timer
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current);
      pressTimerRef.current = null;
    }

    // If it was a long press (video), stop recording
    if (isLongPressRef.current && isRecording && cameraRef.current) {
      try {
        cameraRef.current.stopRecording();
      } catch (err) {
        console.warn("Manual stop error", err);
      }
    }
    // If it was a short press (photo), takePicture will be called by onPress
    isLongPressRef.current = false;
  };

  const handleCapturePress = () => {
    if (isRecording) {
      return;
    }
    if (captureMode === 'photo') {
      takePicture();
    } else if (captureMode === 'boomerang') {
      captureBoomerang();
    }
  };

  // Boomerang playback effect - play forward then reverse
  useEffect(() => {
    if (!recordedUri || !videoRef.current || !isBoomerangClip) return;

    let isActive = true;
    let video: Video | null = null;

    const setupBoomerangPlayback = async () => {
      try {
        // Wait for video ref to be ready
        await new Promise(resolve => setTimeout(resolve, 300));
        
        video = videoRef.current;
        if (!video || !isActive) return;

        // Load the video first
        try {
          await video.unloadAsync();
        } catch (unloadErr) {
          console.warn("Video unload error", unloadErr);
        }

        await video.loadAsync({ uri: recordedUri }, { shouldPlay: false, isLooping: false });
        
        // Get video duration
        const status = await video.getStatusAsync();
        if (!status.isLoaded || !isActive) {
          console.warn("Video not loaded");
          return;
        }

        const duration = status.durationMillis || 0;
        if (duration === 0) {
          console.warn("Video duration is 0");
          return;
        }

        // Function to handle boomerang loop
        const playBoomerang = async () => {
          if (!video || !isActive) return;

          try {
            // Play forward from start
            await video.setPositionAsync(0);
            await video.playAsync();
            setIsPlayingForward(true);

            // Wait for video to finish playing forward
            const waitForFinish = async () => {
              while (isActive && video) {
                const status = await video.getStatusAsync();
                if (!status.isLoaded || !isActive) break;
                
                if (status.didJustFinish || (status.positionMillis && status.positionMillis >= duration - 100)) {
                  break;
                }
                await new Promise(resolve => setTimeout(resolve, 50));
              }
            };
            await waitForFinish();

            if (!isActive || !video) return;

            // Play in reverse by seeking backward frame by frame
            setIsPlayingForward(false);
            const reverseStep = 33; // ~30fps for smooth reverse
            let currentPos = duration;

            const reversePlay = async () => {
              if (!isActive || !video) return;

              if (currentPos <= 0) {
                currentPos = 0;
                // Restart the boomerang loop
                if (isActive) {
                  setTimeout(() => playBoomerang(), 50);
                }
                return;
              }

              currentPos = Math.max(0, currentPos - reverseStep);
              try {
                await video.setPositionAsync(currentPos);
                if (isActive) {
                  playbackIntervalRef.current = setTimeout(reversePlay, reverseStep);
                }
              } catch (err) {
                console.warn("Reverse playback error", err);
              }
            };

            reversePlay();
          } catch (err) {
            console.warn("Boomerang playback error", err);
          }
        };

        // Start the boomerang loop
        playBoomerang();
      } catch (err) {
        console.warn("Setup boomerang error", err);
        Alert.alert("Playback Error", "Failed to play video. The file might be corrupted.");
      }
    };

    setupBoomerangPlayback();

    // Cleanup
    return () => {
      isActive = false;
      if (playbackIntervalRef.current) {
        clearTimeout(playbackIntervalRef.current);
        playbackIntervalRef.current = null;
      }
      if (video) {
        video.pauseAsync().catch(() => {});
        video.unloadAsync().catch(() => {});
      }
    };
  }, [recordedUri, isBoomerangClip]);

  // Save to gallery (works for both photos and videos)
  const saveToGallery = async () => {
    const uriToSave = recordedUri || capturedPhoto;
    if (!uriToSave) {
      Alert.alert(
        "Nothing to save",
        captureMode === 'photo' ? "Take a photo first." : "Capture a boomerang or record a video first."
      );
      return;
    }

    setLoading(true);
    try {
      console.log("Saving URI:", uriToSave);
      
      // Check if the file exists
      try {
        const fileInfo = await FileSystem.getInfoAsync(uriToSave);
        if (!fileInfo.exists) {
          throw new Error("File does not exist at the specified URI");
        }
      } catch (fileCheckErr: any) {
        console.warn("Could not check file existence:", fileCheckErr);
        // Continue anyway - MediaLibrary might still be able to access it
      }

      // Try to request permission first, but skip if AUDIO permission error
      let hasPermission = mediaPermission;
      let skipMediaLibrary = false;
      
      if (hasPermission === null || hasPermission === false) {
        try {
          const permission = await MediaLibrary.requestPermissionsAsync();
          hasPermission = permission.granted;
          setMediaPermission(permission.granted);
        } catch (permErr: any) {
          console.warn("Permission request error:", permErr);
          const errorMsg = permErr?.message || permErr?.toString() || "";
          // If AUDIO permission error, skip MediaLibrary and use sharing
          if (errorMsg.includes("AUDIO permission") || errorMsg.includes("audio")) {
            console.log("AUDIO permission error detected, using share fallback");
            skipMediaLibrary = true;
          }
        }
      }
      
      // Skip MediaLibrary if we detected AUDIO permission issue
      if (skipMediaLibrary) {
        throw new Error("AUDIO_PERMISSION_ERROR");
      }
      
      // Try to save using MediaLibrary
      try {
        // Create asset from the URI
        const asset = await MediaLibrary.createAssetAsync(uriToSave);
        
        if (!asset || !asset.id) {
          throw new Error("Failed to create asset - no asset ID returned");
        }

        console.log("Asset created:", asset.id);

        // Try to add to album (create if doesn't exist)
        const albumName = recordedUri ? "Boomerangs" : "Photos";
        
        try {
          // Check if album exists
          const albums = await MediaLibrary.getAlbumsAsync();
          const existingAlbum = albums.find(album => album.title === albumName);
          
          if (existingAlbum) {
            // Add to existing album
            await MediaLibrary.addAssetsToAlbumAsync([asset], existingAlbum, false);
            console.log("Added to existing album:", albumName);
          } else {
            // Create new album and add asset
            await MediaLibrary.createAlbumAsync(albumName, asset, false);
            console.log("Created new album:", albumName);
          }
        } catch (albumErr) {
          console.warn("Album operation failed, but asset was saved:", albumErr);
          // Asset is still saved, just not in an album
        }
        
        Alert.alert("Saved", `${recordedUri ? "Boomerang" : "Photo"} saved to gallery.`);
        setLoading(false);
        return;
      } catch (mediaLibErr: any) {
        console.warn("MediaLibrary save failed, trying share as fallback:", mediaLibErr);
        
        const errorMsg = mediaLibErr?.message || mediaLibErr?.toString() || "";
        const isAudioError = errorMsg.includes("AUDIO permission") || errorMsg.includes("audio");
        
        // Fallback: Use sharing if MediaLibrary fails (works in Expo Go)
        if (await Sharing.isAvailableAsync()) {
          try {
            await Sharing.shareAsync(uriToSave, {
              mimeType: recordedUri ? 'video/mp4' : 'image/jpeg',
              dialogTitle: `Share ${recordedUri ? 'Boomerang' : 'Photo'}`,
            });
            Alert.alert(
              "Shared", 
              isAudioError 
                ? `Due to permission limitations, please save the ${recordedUri ? "boomerang" : "photo"} from the share menu.`
                : `You can save the ${recordedUri ? "boomerang" : "photo"} from the share menu.`
            );
            setLoading(false);
            return;
          } catch (shareErr) {
            console.error("Sharing also failed:", shareErr);
            throw new Error("Both save and share failed. Please try again or check permissions.");
          }
        } else {
          throw new Error("MediaLibrary is not available and sharing is not supported on this device.");
        }
      }
    } catch (err: any) {
      console.error("Save error details:", err);
      const errorMessage = err?.message || err?.toString() || "Unknown error";
      
      // If AUDIO permission error, try sharing directly
      if (errorMessage.includes("AUDIO_PERMISSION_ERROR") || errorMessage.includes("AUDIO permission") || errorMessage.includes("audio")) {
        try {
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(uriToSave, {
              mimeType: recordedUri ? 'video/mp4' : 'image/jpeg',
              dialogTitle: `Share ${recordedUri ? 'Boomerang' : 'Photo'}`,
            });
            Alert.alert(
              "Shared", 
              `Due to permission limitations, please save the ${recordedUri ? "boomerang" : "photo"} from the share menu.`
            );
            setLoading(false);
            return;
          }
        } catch (shareErr) {
          console.error("Sharing failed:", shareErr);
        }
      }
      
      // Provide helpful error message
      let userMessage = `Could not save the ${recordedUri ? "recording" : "photo"}.\n\nError: ${errorMessage}`;
      
      if (errorMessage.includes("permission") || errorMessage.includes("Permission")) {
        userMessage += "\n\nPlease grant storage/media permissions in your device settings.";
      } else if (errorMessage.includes("AUDIO permission")) {
        userMessage += "\n\nThis app needs to be built with native code for full functionality. Please use a development build.";
      }
      
      Alert.alert("Save failed", userMessage);
    } finally {
      setLoading(false);
    }
  };

  // Toggle grid and ensure UI state
  const toggleGrid = () => setGridOn((v) => !v);

  // Toggle camera front/back
  const toggleCameraType = () =>
    setCameraType((t) => (t === 'back' ? 'front' : 'back'));

  // Open gallery view
  const openGallery = () => {
    if (allPhotos.length === 0) {
      Alert.alert("No Photos", "You haven't taken any photos yet.");
      return;
    }
    setShowGallery(true);
  };

  // Delete photo from gallery
  const deletePhotoFromGallery = (photoUri: string) => {
    Alert.alert(
      "Delete Photo",
      "Are you sure you want to delete this photo?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            setAllPhotos((prev) => prev.filter((uri) => uri !== photoUri));
            // If this is the currently displayed photo, clear it
            if (capturedPhoto === photoUri) {
              setCapturedPhoto(null);
              setIsBoomerangClip(false);
            }
          },
        },
      ]
    );
  };

  // Discard captured photo or video
  const discardMedia = async () => {
    Alert.alert(
      "Discard",
      "Are you sure you want to discard this?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Discard",
          style: "destructive",
          onPress: async () => {
            // Stop video playback if active
            if (videoRef.current) {
              try {
                await videoRef.current.pauseAsync();
                await videoRef.current.unloadAsync();
              } catch (err) {
                console.warn("Error stopping video", err);
              }
            }
            if (playbackIntervalRef.current) {
              clearTimeout(playbackIntervalRef.current);
              playbackIntervalRef.current = null;
            }
            setRecordedUri(null);
            setCapturedPhoto(null);
            setIsBoomerangClip(false);
          },
        },
      ]
    );
  };

  if (!permission) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="white" />
      </View>
    );
  }
  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={{ color: "white" }}>Camera permission is required.</Text>
      </View>
    );
  }

  const currentFilter = FILTERS[filterIndex];

  return (
    <View style={styles.container}>
      <View style={styles.cameraContainer} {...pan.panHandlers}>
        {/* Camera preview, photo preview, or video playback */}
        {!recordedUri && !capturedPhoto ? (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing={cameraType}
          />
        ) : capturedPhoto ? (
          <Image
            source={{ uri: capturedPhoto }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
        ) : (
          <Video
            ref={(v) => {
              videoRef.current = v;
            }}
            source={{ uri: recordedUri! }}
            style={StyleSheet.absoluteFill}
            shouldPlay={false}
            isLooping={false}
            resizeMode={ResizeMode.COVER}
            isMuted
            useNativeControls={false}
            onPlaybackStatusUpdate={(status) => {
              // Handle playback status updates if needed
            }}
            onLoad={() => {
              // Video loaded successfully
              console.log("Video loaded");
            }}
            onError={(error) => {
              console.warn("Video error", error);
              Alert.alert("Video Error", "Failed to load video. Please try recording again.");
            }}
          />
        )}

        {/* Filter overlay (simple tint/overlay approach) */}
        <View style={[StyleSheet.absoluteFill, currentFilter.overlayStyle]} pointerEvents="none" />

        {/* grid overlay */}
        {gridOn && (
          <View style={styles.gridOverlay} pointerEvents="none">
            <View style={[styles.gridLine, { top: "33.33%" }]} />
            <View style={[styles.gridLine, { top: "66.66%" }]} />
            <View style={[styles.gridLineV, { left: "33.33%" }]} />
            <View style={[styles.gridLineV, { left: "66.66%" }]} />
          </View>
        )}

        {/* caption (editable) */}
        <TextInput
          style={styles.caption}
          value={captionText}
          onChangeText={setCaptionText}
          maxLength={40}
          placeholder="Aa"
          placeholderTextColor="rgba(255,255,255,0.5)"
        />
      </View>

      {/* Filter label */}
      <View style={styles.filterRow}>
        <Text style={styles.filterLabel}>{currentFilter.label}</Text>
      </View>

      {/* Mode selector */}
      <View style={styles.modeSelector}>
        {CAPTURE_MODES.map(({ key, label }) => {
          const isActive = captureMode === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.modeBtn, isActive && styles.modeBtnActive]}
              onPress={() => setCaptureMode(key)}
              activeOpacity={0.75}
            >
              <Text style={[styles.modeBtnText, isActive && styles.modeBtnTextActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Controls */}
      <View style={styles.controls}>
        <TouchableOpacity style={styles.smallBtn} onPress={toggleCameraType} activeOpacity={0.7}>
          <Text style={styles.btnText}>🔁</Text>
        </TouchableOpacity>

        {/* Capture button - tap for photo, hold for video */}
        <TouchableOpacity
          style={[styles.captureBtn, isRecording && styles.captureBtnActive]}
          onPress={handleCapturePress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          activeOpacity={0.8}
        />

        <TouchableOpacity
          style={[styles.smallBtn, (recordedUri || capturedPhoto) ? styles.smallBtnActive : {}]}
          onPress={saveToGallery}
          activeOpacity={0.7}
        >
          <Text style={styles.btnText}>⬇️</Text>
        </TouchableOpacity>

        {(recordedUri || capturedPhoto) && (
          <TouchableOpacity
            style={[styles.smallBtn, styles.discardBtn]}
            onPress={discardMedia}
            activeOpacity={0.7}
          >
            <Text style={styles.btnText}>🗑️</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.smallBtn, gridOn ? styles.smallBtnActive : {}]}
          onPress={toggleGrid}
          activeOpacity={0.7}
        >
          <Text style={styles.btnText}>🔳</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.smallBtn, allPhotos.length > 0 ? styles.smallBtnActive : {}]}
          onPress={openGallery}
          activeOpacity={0.7}
        >
          <Text style={styles.btnText}>🖼️</Text>
        </TouchableOpacity>
      </View>

      {/* Filter swipe hints */}
      <View style={styles.swipeHint}>
        <Text style={{ color: "white", opacity: 0.8 }}>Swipe left / right to change filter</Text>
      </View>

      {/* Save / clear recorded clip or photo UI */}
      {(recordedUri || capturedPhoto) && (
        <View style={styles.playbackControls}>
          <TouchableOpacity
            style={styles.playbackBtn}
            onPress={async () => {
              // Stop video playback and clear -> return to live camera
              if (videoRef.current) {
                try {
                  await videoRef.current.pauseAsync();
                  await videoRef.current.unloadAsync();
                } catch (err) {
                  console.warn("Error stopping video", err);
                }
              }
              if (playbackIntervalRef.current) {
                clearTimeout(playbackIntervalRef.current);
                playbackIntervalRef.current = null;
              }
              setRecordedUri(null);
              setCapturedPhoto(null);
              setIsBoomerangClip(false);
            }}
          >
            <Text style={{ color: "white" }}>Back to Live</Text>
          </TouchableOpacity>
        </View>
      )}

      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator color="white" />
          <Text style={{ color: "white", marginTop: 8 }}>Saving...</Text>
        </View>
      )}

      {/* Gallery Modal */}
      <Modal
        visible={showGallery}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setShowGallery(false)}
      >
        <View style={styles.galleryContainer}>
          <View style={styles.galleryHeader}>
            <Text style={styles.galleryTitle}>Gallery ({allPhotos.length})</Text>
            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => setShowGallery(false)}
            >
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          {allPhotos.length === 0 ? (
            <View style={styles.emptyGallery}>
              <Text style={styles.emptyGalleryText}>No photos yet</Text>
              <Text style={styles.emptyGallerySubtext}>Take some pictures to see them here</Text>
            </View>
          ) : (
            <FlatList
              data={allPhotos}
              numColumns={3}
              keyExtractor={(item, index) => `${item}-${index}`}
              contentContainerStyle={styles.galleryGrid}
              renderItem={({ item, index }) => (
                <TouchableOpacity
                  style={styles.galleryItem}
                  onPress={() => {
                    setCapturedPhoto(item);
                    setShowGallery(false);
                  }}
                  onLongPress={() => deletePhotoFromGallery(item)}
                >
                  <Image
                    source={{ uri: item }}
                    style={styles.galleryImage}
                    resizeMode="cover"
                  />
                  <View style={styles.photoNumberBadge}>
                    <Text style={styles.photoNumberText}>{index + 1}</Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

// Styles
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  cameraContainer: { flex: 1, backgroundColor: "#000" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#000" },

  controls: {
    position: "absolute",
    bottom: Platform.OS === "ios" ? 28 : 16,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "space-evenly",
    alignItems: "center",
    zIndex: 60,
    paddingHorizontal: 12,
  },
  smallBtn: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  smallBtnActive: {
    backgroundColor: "rgba(29,185,84,0.95)",
  },
  discardBtn: {
    backgroundColor: "rgba(255,59,48,0.8)",
  },
  btnText: { fontSize: 18, color: "white" },
  captureBtn: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 4,
    borderColor: "white",
    backgroundColor: "rgba(255,255,255,0.18)",
    marginHorizontal: 6,
  },
  captureBtnActive: {
    backgroundColor: "red",
    borderColor: "rgba(255,255,255,0.9)",
  },

  // caption
  caption: {
    position: "absolute",
    top: 36,
    left: "10%",
    right: "10%",
    minHeight: 36,
    color: "white",
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
    backgroundColor: "transparent",
    zIndex: 70,
  },

  // filter row
  filterRow: {
    position: "absolute",
    bottom: 140,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 70,
  },
  filterLabel: { color: "white", fontSize: 15, fontWeight: "700", paddingHorizontal: 12 },

  modeSelector: {
    position: "absolute",
    bottom: 94,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    columnGap: 12,
    zIndex: 68,
  },
  modeBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.45)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  modeBtnActive: {
    backgroundColor: "rgba(29,185,84,0.85)",
    borderColor: "rgba(255,255,255,0.9)",
  },
  modeBtnText: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 14,
    fontWeight: "600",
  },
  modeBtnTextActive: {
    color: "#fff",
  },

  // grid overlay
  gridOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 50,
    pointerEvents: "none",
  },
  gridLine: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: "rgba(255,255,255,0.15)",
  },
  gridLineV: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: "rgba(255,255,255,0.15)",
  },

  swipeHint: {
    position: "absolute",
    top: 12,
    left: 12,
    zIndex: 80,
  },

  playbackControls: {
    position: "absolute",
    top: 12,
    right: 12,
    zIndex: 80,
  },
  playbackBtn: {
    backgroundColor: "rgba(255,255,255,0.08)",
    padding: 8,
    borderRadius: 8,
  },

  loadingOverlay: {
    position: "absolute",
    inset: 0,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 200,
  },

  // Gallery styles
  galleryContainer: {
    flex: 1,
    backgroundColor: "#000",
  },
  galleryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: Platform.OS === "ios" ? 50 : 20,
    paddingBottom: 20,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.1)",
  },
  galleryTitle: {
    color: "white",
    fontSize: 20,
    fontWeight: "700",
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    color: "white",
    fontSize: 20,
    fontWeight: "700",
  },
  galleryGrid: {
    padding: 4,
  },
  galleryItem: {
    flex: 1,
    aspectRatio: 1,
    margin: 4,
    borderRadius: 8,
    overflow: "hidden",
    position: "relative",
  },
  galleryImage: {
    width: "100%",
    height: "100%",
  },
  photoNumberBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: "rgba(0,0,0,0.6)",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  photoNumberText: {
    color: "white",
    fontSize: 12,
    fontWeight: "600",
  },
  emptyGallery: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 40,
  },
  emptyGalleryText: {
    color: "white",
    fontSize: 24,
    fontWeight: "700",
    marginBottom: 8,
  },
  emptyGallerySubtext: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 16,
    textAlign: "center",
  },
});