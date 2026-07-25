#!/bin/bash

# EllaBox AI Robot - Build System with Enhanced UI
# Reconstructed after accidental wipe

FQBN="espressif:esp32:esp32s3:PSRAM=opi,FlashSize=16M,PartitionScheme=esp_sr_16,UploadSpeed=460800,USBMode=hwcdc,CDCOnBoot=default"
SKETCH="./ellabox"
BUILD_PATH="./build-ellabox"
CACHE_PATH="./.arduino-cache"
PORT="/dev/ttyACM0"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
MAGENTA='\033[0;35m'
CYAN='\033[0;36m'
WHITE='\033[1;37m'
NC='\033[0m' # No Color
BOLD='\033[1m'

# Spinner function for unknown duration tasks
spinner() {
    local pid=$1
    local message=$2
    local spin='⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'
    local i=0
    
    echo -ne "${CYAN}${message}${NC} "
    while kill -0 $pid 2>/dev/null; do
        i=$(( (i+1) %10 ))
        printf "\r${CYAN}${message}${NC} ${MAGENTA}${spin:$i:1}${NC}"
        sleep 0.1
    done
    printf "\r${CYAN}${message}${NC} ${GREEN}✓${NC}\n"
}

# Show menu function
show_menu() {
    clear
    echo -e "${BOLD}${MAGENTA}"
    echo "╔════════════════════════════════════════╗"
    echo "║     EllaBox AI Robot - Build Menu      ║"
    echo "╚════════════════════════════════════════╝"
    echo -e "${NC}"
    echo -e "${CYAN}Board:${NC} ESP32-S3 (16MB Flash, 8MB PSRAM)"
    echo -e "${CYAN}Port:${NC} $PORT"
    echo ""
    echo -e "${WHITE}1)${NC} ${GREEN}Compile${NC}"
    echo -e "${WHITE}2)${NC} ${YELLOW}Upload${NC}"
    echo -e "${WHITE}3)${NC} ${BLUE}Monitor (Serial)${NC}"
    echo -e "${WHITE}4)${NC} ${MAGENTA}Compile & Upload (USB)${NC}"
    echo -e "${WHITE}5)${NC} ${RED}Clean Build${NC}"
    echo -e "${WHITE}6)${NC} ${YELLOW}Upload (OTA)${NC}"
    echo -e "${WHITE}7)${NC} ${CYAN}Compile & Upload (OTA)${NC}"
    echo -e "${WHITE}8)${NC} ${MAGENTA}Flash ESP-SR Wake Word Model (USB)${NC}"
    echo ""
    echo -e "${WHITE}C)${NC} ${GREEN}Compile Arduino Co-Processor${NC}"
    echo -e "${WHITE}V)${NC} ${YELLOW}Upload Arduino Co-Processor${NC}"
    echo ""
    echo -e "${WHITE}W)${NC} ${GREEN}Compile Arduino Motor Hardware Test${NC}"
    echo -e "${WHITE}E)${NC} ${YELLOW}Upload Arduino Motor Hardware Test${NC}"
    echo -e "${WHITE}q)${NC} Quit"
    echo ""
    echo -ne "${BOLD}Select option: ${NC}"
}

# Main loop
while true; do
    show_menu
    read opt

    case $opt in
        1)
            echo ""
            echo -e "${BOLD}${GREEN}━━━ Compiling EllaBox ━━━${NC}"
            echo ""
            
            # Show verbose output directly (no spinner, no log hiding)
            echo -e "${CYAN}Running: arduino-cli compile --fqbn \"$FQBN\" --build-path \"$BUILD_PATH\" --build-cache-path \"$CACHE_PATH\" --verbose \"$SKETCH\"${NC}"
            echo ""
            
            arduino-cli compile --fqbn "$FQBN" --build-path "$BUILD_PATH" --build-cache-path "$CACHE_PATH" --verbose "$SKETCH" 2>&1 | tee build_output.log
            compile_status=${PIPESTATUS[0]}
            
            if [ $compile_status -eq 0 ]; then
                echo ""
                echo -e "${GREEN}✓ Compilation successful!${NC}"
                echo ""
                # Show memory usage
                if [ -f "$BUILD_PATH/ellabox.ino.elf" ]; then
                    echo -e "${CYAN}Memory Usage:${NC}"
                    size "$BUILD_PATH/ellabox.ino.elf" | tail -n 1 | awk '{printf "  RAM:   %s bytes\n  Flash: %s bytes\n", $2+$3, $1}'
                fi
            else
                echo ""
                echo -e "${BOLD}${RED}✗ Compilation failed! Here are the errors:${NC}"
                grep -i "error:" build_output.log | tail -n 10
                echo ""
                echo -e "${YELLOW}(Full log saved to build_output.log)${NC}"
            fi
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        2)
            echo ""
            if [ ! -f "$BUILD_PATH/ellabox.ino.bin" ]; then
                echo -e "${RED}✗ No compiled binary found. Compile first!${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            echo -e "${BOLD}${YELLOW}━━━ Uploading to ESP32 ━━━${NC}"
            echo ""
            
            # Check if device is connected (skip check for OTA IP addresses)
            if [[ "$PORT" == /dev/* ]] && [ ! -e "$PORT" ]; then
                echo -e "${RED}✗ Device not found at $PORT${NC}"
                echo -e "${YELLOW}  Please connect your ESP32 and try again${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            cp /home/dejiguru/.arduino15/packages/esp32/tools/esp32s3-libs/3.3.8/esp_sr/srmodels.bin "$BUILD_PATH/srmodels.bin"

            arduino-cli upload -p "$PORT" --fqbn "$FQBN" --input-dir "$BUILD_PATH" --verbose &
            upload_pid=$!
            spinner $upload_pid "Uploading firmware"
            wait $upload_pid
            upload_status=$?
            
            if [ $upload_status -eq 0 ]; then
                echo ""
                echo -e "${GREEN}✓ Upload successful!${NC}"
                echo -e "${CYAN}  Device is ready at $PORT${NC}"
            else
                echo ""
                echo -e "${RED}✗ Upload failed!${NC}"
                echo -e "${YELLOW}  Check USB connection and try again${NC}"
            fi
            
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        3)
            echo ""
            echo -e "${BOLD}${BLUE}━━━ Serial Monitor ━━━${NC}"
            echo -e "${CYAN}Press Ctrl+C to exit${NC}"
            echo ""
            sleep 1
            arduino-cli monitor -p "$PORT" -c baudrate=115200 --timestamp
            ;;
        4)
            echo ""
            echo -e "${BOLD}${MAGENTA}━━━ Compile & Upload ━━━${NC}"
            echo ""
            
            # Compile
            echo -e "${GREEN}Step 1/2: Compiling...${NC}"
            echo ""
            echo -e "${CYAN}Running: arduino-cli compile --fqbn \"$FQBN\" --build-path \"$BUILD_PATH\" --build-cache-path \"$CACHE_PATH\" --verbose \"$SKETCH\"${NC}"
            echo ""
            
            arduino-cli compile --fqbn "$FQBN" --build-path "$BUILD_PATH" --build-cache-path "$CACHE_PATH" --verbose "$SKETCH" 2>&1 | tee build_output.log
            compile_status=${PIPESTATUS[0]}
            
            if [ $compile_status -ne 0 ]; then
                echo ""
                echo -e "${BOLD}${RED}✗ Compilation failed! Here are the errors:${NC}"
                grep -i "error:" build_output.log | tail -n 10
                echo ""
                echo -e "${YELLOW}(Full log saved to build_output.log)${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            echo -e "${GREEN}✓ Compilation successful${NC}"
            echo ""
            
            # Ask for confirmation before upload
            echo -ne "${YELLOW}Upload to device? (y/n): ${NC}"
            read -n 1 confirm
            echo ""
            
            if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
                echo -e "${CYAN}Upload cancelled${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            echo ""
            # Upload
            echo -e "${YELLOW}Step 2/2: Uploading...${NC}"
            
            # Check if device is connected (skip check for OTA IP addresses)
            if [[ "$PORT" == /dev/* ]] && [ ! -e "$PORT" ]; then
                echo -e "${RED}✗ Device not found at $PORT${NC}"
                echo -e "${YELLOW}  Please connect your ESP32 and try again${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            cp /home/dejiguru/.arduino15/packages/esp32/tools/esp32s3-libs/3.3.8/esp_sr/srmodels.bin "$BUILD_PATH/srmodels.bin"
            arduino-cli upload -p "$PORT" --fqbn "$FQBN" --input-dir "$BUILD_PATH" --verbose &
            upload_pid=$!
            spinner $upload_pid "Uploading firmware"
            wait $upload_pid
            upload_status=$?
            
            if [ $upload_status -eq 0 ]; then
                echo ""
                echo -e "${GREEN}✓ Upload successful!${NC}"
                echo -e "${CYAN}  Device is ready at $PORT${NC}"
                echo ""
                echo -ne "${BLUE}Start serial monitor? (y/n): ${NC}"
                read -n 1 monitor_confirm
                echo ""
                
                if [ "$monitor_confirm" = "y" ] || [ "$monitor_confirm" = "Y" ]; then
                    echo ""
                    echo -e "${BOLD}${BLUE}━━━ Serial Monitor ━━━${NC}"
                    echo -e "${CYAN}Press Ctrl+C to exit${NC}"
                    echo ""
                    sleep 1
                    arduino-cli monitor -p "$PORT" -c baudrate=115200 --timestamp
                fi
            else
                echo ""
                echo -e "${RED}✗ Upload failed!${NC}"
                echo -e "${YELLOW}  Check USB connection and try again${NC}"
            fi
            
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        5)
            echo ""
            echo -e "${BOLD}${RED}━━━ Cleaning Build ━━━${NC}"
            echo ""
            if [ -d "$BUILD_PATH" ] || [ -d "$CACHE_PATH" ]; then
                rm -rf "$BUILD_PATH" "$CACHE_PATH"
                echo -e "${GREEN}✓ Build artifacts cleaned${NC}"
                echo -e "${CYAN}  Removed: $BUILD_PATH${NC}"
                echo -e "${CYAN}  Removed: $CACHE_PATH${NC}"
            else
                echo -e "${YELLOW}  No build artifacts to clean${NC}"
            fi
            
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        6)
            echo ""
            if [ ! -f "$BUILD_PATH/ellabox.ino.bin" ]; then
                echo -e "${RED}✗ No compiled binary found. Compile first!${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            echo -e "${BOLD}${YELLOW}━━━ Uploading OTA to ellabox.local ━━━${NC}"
            echo ""
            
            python3 /home/dejiguru/Arduino/hardware/espressif/esp32/tools/espota.py -i 10.45.52.49 -p 3232 -f "$BUILD_PATH/ellabox.ino.bin"
            upload_status=$?
            
            if [ $upload_status -eq 0 ]; then
                echo ""
                echo -e "${GREEN}✓ OTA Upload successful!${NC}"
                echo -e "${CYAN}  Device is ready at ellabox.local${NC}"
            else
                echo ""
                echo -e "${RED}✗ OTA Upload failed!${NC}"
                echo -e "${YELLOW}  Check if ELLA is powered on and connected to Wi-Fi${NC}"
            fi
            
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        7)
            echo ""
            echo -e "${BOLD}${CYAN}━━━ Compile & Upload (OTA) ━━━${NC}"
            echo ""
            
            # Compile
            echo -e "${GREEN}Step 1/2: Compiling...${NC}"
            echo ""
            echo -e "${CYAN}Running: arduino-cli compile --fqbn \"$FQBN\" --build-path \"$BUILD_PATH\" --build-cache-path \"$CACHE_PATH\" --verbose \"$SKETCH\"${NC}"
            echo ""
            
            arduino-cli compile --fqbn "$FQBN" --build-path "$BUILD_PATH" --build-cache-path "$CACHE_PATH" --verbose "$SKETCH" 2>&1 | tee build_output.log
            compile_status=${PIPESTATUS[0]}
            
            if [ $compile_status -ne 0 ]; then
                echo ""
                echo -e "${BOLD}${RED}✗ Compilation failed! Here are the errors:${NC}"
                grep -i "error:" build_output.log | tail -n 10
                echo ""
                echo -e "${YELLOW}(Full log saved to build_output.log)${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            echo -e "${GREEN}✓ Compilation successful${NC}"
            echo ""
            
            # Ask for confirmation before upload
            echo -ne "${YELLOW}Upload via OTA to ellabox.local? (y/n): ${NC}"
            read -n 1 confirm
            echo ""
            
            if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
                echo -e "${CYAN}Upload cancelled${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            echo ""
            # Upload via OTA
            echo -e "${YELLOW}Step 2/2: Uploading OTA...${NC}"
            
            python3 /home/dejiguru/Arduino/hardware/espressif/esp32/tools/espota.py -i 10.45.52.49 -p 3232 -f "$BUILD_PATH/ellabox.ino.bin"
            upload_status=$?
            
            if [ $upload_status -eq 0 ]; then
                echo ""
                echo -e "${GREEN}✓ OTA Upload successful!${NC}"
                echo -e "${CYAN}  Device is ready at ellabox.local${NC}"
            else
                echo ""
                echo -e "${RED}✗ OTA Upload failed!${NC}"
                echo -e "${YELLOW}  Check if ELLA is powered on and connected to Wi-Fi${NC}"
            fi
            
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        8)
            echo ""
            echo -e "${BOLD}${MAGENTA}━━━ Flashing Wake Word Model ━━━${NC}"
            echo ""
            # Check if device is connected
            if [[ "$PORT" == /dev/* ]] && [ ! -e "$PORT" ]; then
                echo -e "${RED}✗ Device not found at $PORT${NC}"
                echo -e "${YELLOW}  Please connect your ESP32 and try again${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            echo -e "${CYAN}Flashing srmodels.bin to 0xC10000...${NC}"
            ~/.arduino15/packages/esp32/tools/esptool_py/5.2.0/esptool --chip esp32s3 --port "$PORT" --baud 460800 write_flash 0xC10000 ~/.arduino15/packages/esp32/tools/esp32s3-libs/3.3.8/esp_sr/srmodels.bin
            
            echo ""
            echo -e "${GREEN}✓ Model Flash complete!${NC}"
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        c|C)
            echo ""
            echo -e "${BOLD}${GREEN}━━━ Compiling Arduino Motor Co-Processor ━━━${NC}"
            echo ""
            
            ARDUINO_SKETCH="./arduino_motor_coprocessor"
            ARDUINO_BUILD_PATH="./build-arduino-motor"
            ARDUINO_FQBN="arduino:avr:nano" # Change to arduino:avr:uno if using Uno
            
            echo -e "${CYAN}Running: arduino-cli compile --fqbn \"$ARDUINO_FQBN\" --build-path \"$ARDUINO_BUILD_PATH\" --verbose \"$ARDUINO_SKETCH\"${NC}"
            echo ""
            
            arduino-cli compile --fqbn "$ARDUINO_FQBN" --build-path "$ARDUINO_BUILD_PATH" --verbose "$ARDUINO_SKETCH"
            compile_status=$?
            
            if [ $compile_status -eq 0 ]; then
                echo ""
                echo -e "${GREEN}✓ Arduino Co-Processor Compilation successful!${NC}"
            else
                echo ""
                echo -e "${RED}✗ Arduino Co-Processor Compilation failed!${NC}"
            fi
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        v|V)
            echo ""
            echo -e "${BOLD}${YELLOW}━━━ Uploading Arduino Motor Co-Processor ━━━${NC}"
            echo ""
            
            ARDUINO_BUILD_PATH="./build-arduino-motor"
            ARDUINO_FQBN="arduino:avr:nano" # Change to arduino:avr:uno if using Uno
            
            if [ ! -f "$ARDUINO_BUILD_PATH/arduino_motor_coprocessor.ino.hex" ]; then
                echo -e "${RED}✗ No compiled binary found. Compile Arduino Co-Processor first (option C)!${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            # Check if device is connected
            if [ ! -e "$PORT" ]; then
                echo -e "${RED}✗ Device not found at $PORT${NC}"
                echo -e "${YELLOW}  Please connect your Arduino and try again${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            arduino-cli upload -p "$PORT" --fqbn "$ARDUINO_FQBN" --input-dir "$ARDUINO_BUILD_PATH" --verbose
            upload_status=$?
            
            if [ $upload_status -eq 0 ]; then
                echo ""
                echo -e "${GREEN}✓ Arduino Co-Processor Upload successful!${NC}"
                echo ""
                echo -ne "${BLUE}Start serial monitor? (y/n): ${NC}"
                read -n 1 monitor_confirm
                echo ""
                
                if [ "$monitor_confirm" = "y" ] || [ "$monitor_confirm" = "Y" ]; then
                    echo ""
                    echo -e "${BOLD}${BLUE}━━━ Serial Monitor ━━━${NC}"
                    echo -e "${CYAN}Press Ctrl+C to exit${NC}"
                    echo ""
                    sleep 1
                    arduino-cli monitor -p "$PORT" -c baudrate=115200 --timestamp
                fi
            else
                echo ""
                echo -e "${RED}✗ Upload failed! (If Nano, try changing FQBN to arduino:avr:nano:cpu=atmega328old in build.sh)${NC}"
            fi
            
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        w|W)
            echo ""
            echo -e "${BOLD}${GREEN}━━━ Compiling Arduino Motor Hardware Test ━━━${NC}"
            echo ""
            
            ARDUINOTEST_SKETCH="./arduino_motor_test"
            ARDUINOTEST_BUILD_PATH="./build-arduino-motor-test"
            ARDUINOTEST_FQBN="arduino:avr:nano"
            
            echo -e "${CYAN}Running: arduino-cli compile --fqbn \"$ARDUINOTEST_FQBN\" --build-path \"$ARDUINOTEST_BUILD_PATH\" --verbose \"$ARDUINOTEST_SKETCH\"${NC}"
            echo ""
            
            arduino-cli compile --fqbn "$ARDUINOTEST_FQBN" --build-path "$ARDUINOTEST_BUILD_PATH" --verbose "$ARDUINOTEST_SKETCH"
            compile_status=$?
            
            if [ $compile_status -eq 0 ]; then
                echo ""
                echo -e "${GREEN}✓ Arduino Hardware Test Compilation successful!${NC}"
            else
                echo ""
                echo -e "${RED}✗ Arduino Hardware Test Compilation failed!${NC}"
            fi
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        e|E)
            echo ""
            echo -e "${BOLD}${YELLOW}━━━ Uploading Arduino Motor Hardware Test ━━━${NC}"
            echo ""
            
            ARDUINOTEST_BUILD_PATH="./build-arduino-motor-test"
            ARDUINOTEST_FQBN="arduino:avr:nano"
            
            if [ ! -f "$ARDUINOTEST_BUILD_PATH/arduino_motor_test.ino.hex" ]; then
                echo -e "${RED}✗ No compiled binary found. Compile Arduino Test first (option W)!${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            # Check if device is connected
            if [ ! -e "$PORT" ]; then
                echo -e "${RED}✗ Device not found at $PORT${NC}"
                echo -e "${YELLOW}  Please connect your Arduino and try again${NC}"
                echo ""
                echo -ne "${CYAN}Press Enter to continue...${NC}"
                read
                continue
            fi
            
            arduino-cli upload -p "$PORT" --fqbn "$ARDUINOTEST_FQBN" --input-dir "$ARDUINOTEST_BUILD_PATH" --verbose
            upload_status=$?
            
            if [ $upload_status -eq 0 ]; then
                echo ""
                echo -e "${GREEN}✓ Arduino Hardware Test Upload successful!${NC}"
                echo ""
                echo -e "${CYAN}═══════════════════════════════════════════${NC}"
                echo -e "${BOLD}${MAGENTA}    ARDUINO MOTOR HARDWARE TEST RUNNING!${NC}"
                echo -e "${CYAN}═══════════════════════════════════════════${NC}"
                echo ""
                echo -ne "${BLUE}Start serial monitor? (y/n): ${NC}"
                read -n 1 monitor_confirm
                echo ""
                
                if [ "$monitor_confirm" = "y" ] || [ "$monitor_confirm" = "Y" ]; then
                    echo ""
                    echo -e "${BOLD}${BLUE}━━━ Serial Monitor ━━━${NC}"
                    echo -e "${CYAN}Press Ctrl+C to exit${NC}"
                    echo ""
                    sleep 1
                    arduino-cli monitor -p "$PORT" -c baudrate=115200 --timestamp
                fi
            else
                echo ""
                echo -e "${RED}✗ Upload failed! (If Nano, try changing FQBN to arduino:avr:nano:cpu=atmega328old in build.sh)${NC}"
            fi
            
            echo ""
            echo -ne "${CYAN}Press Enter to continue...${NC}"
            read
            ;;
        q|Q)
            echo ""
            echo -e "${CYAN}Goodbye!${NC}"
            exit 0
            ;;
        *)
            echo ""
            echo -e "${RED}✗ Invalid option${NC}"
            sleep 1
            ;;
    esac
done
