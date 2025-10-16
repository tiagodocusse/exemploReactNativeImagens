import { StatusBar } from 'expo-status-bar';
import { Button, StyleSheet, View, Text } from 'react-native';
import { Camera, useCameraDevice, useCameraPermission, useFrameProcessor, useCameraFormat } from 'react-native-vision-camera';
import { useEffect, useState } from 'react';
import { runOnJS } from 'react-native-reanimated';
import { useSharedValue } from 'react-native-reanimated';
import { Worklets } from 'react-native-worklets-core';
import { PNG } from 'pngjs/browser';
import * as FileSystem from 'expo-file-system';
import { Buffer } from 'buffer';
import { Image } from 'expo-image';

export default function App() {

  const larguraRedimensionamento = 640 / 8;
  const alturaRedimensionamento = 480 / 8;
  const threshold = 128;

  const larguraFinal = alturaRedimensionamento;
  const alturaFinal = larguraRedimensionamento;

  const [cameraAtual, setCameraAtual] = useState('front');
  const device = useCameraDevice(cameraAtual);

  const { hasPermission, requestPermission } = useCameraPermission();
  const format = useCameraFormat(device, [{ videoResolution: { width: larguraRedimensionamento, height: alturaRedimensionamento }, }]); //se menor que 640x480 fica em 640x480

  const capturar = useSharedValue(false);

  const [ultimaFotoBW, setUltimaFotoBW] = useState(null);
  const [ultimaFotoBI, setUltimaFotoBI] = useState(null);
  const [ultimaFotoLI, setUltimaFotoLI] = useState(null);

  const handleTrocarCamera = () => {
    if (cameraAtual === 'front')
      setCameraAtual('back');
    else
      setCameraAtual('front');
  }

  useEffect(() => {
    if (!hasPermission) {
      requestPermission();
    }
  }, [hasPermission, requestPermission]);

  const handleCapturar = () => {
    capturar.value = true;
  };

  const saveImage = async (finalBuffer, name) => {

    try {
      const width = larguraFinal;
      const height = alturaFinal;
      const png = new PNG({ width, height });

      for (let i = 0; i < width * height; i++) {
        const val = finalBuffer[i];
        const idx = i * 4;

        png.data[idx] = val;     // R
        png.data[idx + 1] = val; // G
        png.data[idx + 2] = val; // B
        png.data[idx + 3] = 255; // A
      }

      const chunks = PNG.sync.write(png);
      const base64Image = Buffer.from(chunks).toString('base64');

      const filePath = `${FileSystem.documentDirectory}${name}-${new Date()}.png`;
      await FileSystem.writeAsStringAsync(filePath, base64Image, {
        encoding: FileSystem.EncodingType.Base64
      });

      console.log('Imagem salva em:', filePath);

      if (name === 'bw')
        setUltimaFotoBW(filePath);
      else if (name === 'bin')
        setUltimaFotoBI(filePath);
      else if (name === 'lim')
        setUltimaFotoLI(filePath);
      return filePath;
    }
    catch (ex) {
      console.log(ex);
    }
  };

  const execute = Worklets.createRunOnJS((data) => {
    if (capturar.value) {
      capturar.value = false;

      //preto e branco
      saveImage(data, 'bw');

      const binarizacao = new Uint8Array(larguraFinal * alturaFinal);

      for (let i = 0; i < larguraFinal * alturaFinal; i++) {
        binarizacao[i] = data[i] > threshold ? 255 : 0;
      }

      //binarizada
      saveImage(binarizacao, 'bin');

      const limiarizacao = new Uint8Array(larguraFinal * alturaFinal);

      for (let i = 0; i < larguraFinal * alturaFinal; i++) {
        limiarizacao[i] = data[i] > threshold ? data[i] : 0;
      }

      //limiarizada
      saveImage(limiarizacao, 'lim');
    }
  });

  const frameProcessor = useFrameProcessor((frame) => {
    'worklet';

    const buffer = frame.toArrayBuffer();
    const originalWidth = frame.width;
    const originalHeight = frame.height;

    const resizedWidth = larguraRedimensionamento;
    const resizedHeight = alturaRedimensionamento;

    const resizedBuffer = new Uint8Array(resizedWidth * resizedHeight);
    const widthRatio = originalWidth / resizedWidth;
    const heightRatio = originalHeight / resizedHeight;
    const yBuffer = new Uint8Array(buffer);

    for (let y = 0; y < resizedHeight; y++) {
      for (let x = 0; x < resizedWidth; x++) {
        const origX = Math.floor(x * widthRatio);
        const origY = Math.floor(y * heightRatio);
        const origIndex = origY * originalWidth + origX;
        const targetIndex = y * resizedWidth + x;

        resizedBuffer[targetIndex] = yBuffer[origIndex];
      }
    }

    // Rotação porque o sensor está com 90deg de rotação no sentido horário

    const tempRotatedWidth = larguraFinal;
    const tempRotatedHeight = alturaFinal;

    const W = resizedHeight;
    const H = resizedWidth;

    const finalBuffer = new Uint8Array(W * H);

    for (let y = 0; y < resizedHeight; y++) {
      for (let x = 0; x < resizedWidth; x++) {

        const oldIndex = y * resizedWidth + x;

        const finalX = W - 1 - y;
        const finalY = x;

        const finalIndex = finalY * W + finalX;

        finalBuffer[finalIndex] = resizedBuffer[oldIndex];
      }
    }

    execute(finalBuffer);

  }, []);

  if (!device) {
    return <View style={styles.container}><Text>Dispositivo de câmera não encontrado</Text></View>;
  }

  return (
    <View style={{ flex: 1 }}>
      <Camera
        style={{ ...StyleSheet.absoluteFillObject }}
        device={device}
        isActive={true}
        frameProcessor={frameProcessor}
        pixelFormat="yuv"
        format={format}
      />

      <View style={{
        position: 'absolute',
        right: 16,
        top: 32,
        display: 'flex',
        flexDirection: 'row-reverse'
      }}>
        <Image
          style={{ width: 120, height: 160 }}
          source={ultimaFotoBW}
          contentFit="cover"
          transition={1000}
        />
        <Image
          style={{ width: 120, height: 160 }}
          source={ultimaFotoLI}
          contentFit="cover"
          transition={1000}
        />
        <Image
          style={{ width: 120, height: 160 }}
          source={ultimaFotoBI}
          contentFit="cover"
          transition={1000}
        />
      </View>

      <View style={{
        position: 'absolute',
        bottom: 48,
        left: 0,
        right: 0,
        alignItems: 'center',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        rowGap: 8,
        transform: [{ 'rotate': '90deg' }]
      }}>
        <Button title="Capturar" onPress={handleCapturar} />
        <Button title="Trocar" onPress={handleTrocarCamera} />
        <Button title="Galeria" onPress={() => { }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
});