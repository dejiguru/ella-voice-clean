with open('/home/dejiguru/Arduino/libraries/ESP32-audioI2S-master/src/Audio.cpp', 'r') as f:
    lines = f.readlines()
for line_num in range(7650, 7680):
    print(f"{line_num}: {lines[line_num-1]}", end='')
