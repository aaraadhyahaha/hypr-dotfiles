// Tacet's lock screen as an SDDM theme.
import QtQuick
import QtQml

Rectangle {
    id: root

    // The start scene, in ms
    readonly property int restTime: 900
    readonly property int blockTime: 160
    readonly property int growTime: 900
    readonly property int clockDelay: 495
    readonly property int clockTime: 320
    readonly property int formTime: 160
    readonly property int leaveTime: 200
    readonly property int checkingDelay: 400

    readonly property var ease: [0.25, 0.1, 0.25, 1, 1, 1]
    readonly property var growEase: [0.7, 0, 0.2, 1, 1, 1]

    readonly property real u: height / 864
    readonly property real dim: isNaN(parseFloat(config.dim)) ? 0.3 : parseFloat(config.dim)

    // Scene state, 0 to 1
    property real blockIn: 0
    property real grow: 0
    property real clockIn: 0
    property real formIn: 0
    property real stay: 1

    property string status: ""
    property bool checking: false
    property int sessionIndex: Math.max(0, sessionModel.lastIndex)
    property date now: new Date()
    property alias password: input

    color: "black"

    function px(v) { return Math.round(v * u) }
    function mix(a, b) { return Math.round(a + (b - a) * grow) }

    function userName() {
        if (userModel.lastUser)
            return userModel.lastUser
        const first = users.objectAt(0)
        return first ? first.name : ""
    }

    function submit() {
        if (checking || input.text === "")
            return
        const secret = input.text
        input.clear()
        status = ""
        checking = true
        checkingTimer.restart()
        sddm.login(userName(), secret, sessionIndex)
    }

    function nextSession() {
        if (sessions.count === 0)
            return
        sessionIndex = (sessionIndex + 1) % sessions.count
        status = "Session: " + sessions.objectAt(sessionIndex).name
    }

    FontLoader { id: serif; source: "fonts/TacetSerif-Medium.ttf" }
    FontLoader { id: display; source: "fonts/TacetSerifDisplay-Regular.ttf" }
    FontLoader { id: sans; source: "fonts/SF-Pro-Text-Regular.otf" }
    FontLoader { id: sansMedium; source: "fonts/SF-Pro-Text-Medium.otf" }

    Instantiator {
        id: users
        model: userModel
        delegate: QtObject { required property string name }
    }
    Instantiator {
        id: sessions
        model: sessionModel
        delegate: QtObject { required property string name }
    }

    Connections {
        target: sddm
        function onLoginFailed() {
            checkingTimer.stop()
            root.checking = false
            root.status = "Wrong password. Try again."
            input.forceActiveFocus()
        }
        function onLoginSucceeded() {
            checkingTimer.stop()
            leave.start()
        }
    }

    Timer {
        id: checkingTimer
        interval: root.checkingDelay
        onTriggered: root.status = "Checking\u2026"
    }
    Timer {
        interval: 500
        running: true
        repeat: true
        onTriggered: root.now = new Date()
    }

    SequentialAnimation {
        running: true
        PauseAnimation { duration: root.restTime }
        NumberAnimation {
            target: root; property: "blockIn"; to: 1; duration: root.blockTime
            easing.type: Easing.BezierSpline; easing.bezierCurve: root.ease
        }
        ParallelAnimation {
            NumberAnimation {
                target: root; property: "grow"; to: 1; duration: root.growTime
                easing.type: Easing.BezierSpline; easing.bezierCurve: root.growEase
            }
            SequentialAnimation {
                PauseAnimation { duration: root.clockDelay }
                NumberAnimation {
                    target: root; property: "clockIn"; to: 1; duration: root.clockTime
                    easing.type: Easing.BezierSpline; easing.bezierCurve: root.ease
                }
            }
        }
        NumberAnimation {
            target: root; property: "formIn"; to: 1; duration: root.formTime
            easing.type: Easing.BezierSpline; easing.bezierCurve: root.ease
        }
    }

    NumberAnimation {
        id: leave
        target: root; property: "stay"; to: 0; duration: root.leaveTime
        easing.type: Easing.BezierSpline; easing.bezierCurve: root.ease
    }

    // The mark: a 100-unit box of side 132, centred
    Item {
        id: mark
        readonly property real side: 132 * root.u
        readonly property real originX: (root.width - side) / 2
        readonly property real originY: (root.height - side) / 2

        function edgeX(v) { return Math.round(originX + v * side / 100) }
        function edgeY(v) { return Math.round(originY + v * side / 100) }

        Repeater {
            model: [
                [6.25, 18.75, 93.75, 31.25],
                [6.25, 68.75, 93.75, 81.25],
                [25, 31.25, 75, 56.25]
            ]
            Rectangle {
                required property var modelData
                x: mark.edgeX(modelData[0])
                y: mark.edgeY(modelData[1])
                width: mark.edgeX(modelData[2]) - x
                height: mark.edgeY(modelData[3]) - y
                color: "white"
                antialiasing: false
            }
        }
    }

    // The wallpaper, laid out for the whole screen and clipped by the growing block
    Item {
        id: reveal
        x: root.mix(mark.edgeX(25), 0)
        y: root.mix(mark.edgeY(31.25), 0)
        width: root.mix(mark.edgeX(75) - mark.edgeX(25), root.width)
        height: root.mix(mark.edgeY(56.25) - mark.edgeY(31.25), root.height)
        clip: true
        opacity: root.blockIn

        Rectangle {
            x: -reveal.x
            y: -reveal.y
            width: root.width
            height: root.height
            color: "black"

            Image {
                id: wall
                anchors.fill: parent
                source: config.background ? Qt.resolvedUrl(config.background) : ""
                fillMode: Image.PreserveAspectCrop
                clip: true
                smooth: true
            }
            Rectangle {
                anchors.fill: parent
                color: "black"
                opacity: root.dim
                visible: wall.status === Image.Ready
            }
        }
    }

    // Digits are centred on their own height, not on the line box
    TextMetrics { id: clockMetrics; font: clock.font; text: "H" }

    Text {
        id: clock
        readonly property real capHeight: clockMetrics.tightBoundingRect.height
        x: Math.round((root.width - width) / 2)
        y: Math.round(276 * root.u - (baselineOffset - capHeight / 2))
        text: Qt.formatTime(root.now, "HH:mm")
        color: "white"
        opacity: root.clockIn * root.stay
        renderType: Text.NativeRendering
        font.family: display.name
        font.weight: Font.Normal
        font.pixelSize: root.px(200)
        font.features: ({ "lnum": 1, "tnum": 1 })
    }

    Text {
        x: Math.round((root.width - width) / 2)
        y: root.px(400)
        text: root.now.toLocaleDateString(Qt.locale("en_GB"), "dddd d MMMM")
        color: "white"
        opacity: root.formIn * root.stay
        renderType: Text.NativeRendering
        font.family: serif.name
        font.weight: Font.Medium
        font.pixelSize: root.px(24)
        font.features: ({ "lnum": 1 })
    }

    Rectangle {
        id: field
        readonly property int line: root.px(1.5)
        x: Math.round((root.width - width) / 2)
        y: root.px(640)
        width: root.px(304)
        height: root.px(42)
        radius: root.px(10)
        color: Qt.rgba(18 / 255, 18 / 255, 20 / 255, 0.62)
        opacity: root.formIn * root.stay
        // Stays focusable while transparent; absent on the other screens
        visible: primaryScreen

        Rectangle {
            anchors.fill: parent
            anchors.margins: -field.line
            radius: field.radius + field.line
            color: "transparent"
            border.width: field.line
            border.color: Qt.rgba(1, 1, 1, 0.55)
        }

        Text {
            anchors.centerIn: parent
            visible: input.length === 0
            text: "Password"
            color: Qt.rgba(1, 1, 1, 0.72)
            renderType: Text.NativeRendering
            font: input.font
        }

        TextInput {
            id: input
            anchors.fill: parent
            leftPadding: root.px(14)
            rightPadding: root.px(14)
            horizontalAlignment: TextInput.AlignHCenter
            verticalAlignment: TextInput.AlignVCenter
            clip: true
            focus: true
            echoMode: TextInput.Password
            inputMethodHints: Qt.ImhSensitiveData | Qt.ImhNoPredictiveText
            color: "white"
            selectionColor: Qt.rgba(1, 1, 1, 0.3)
            selectedTextColor: "white"
            renderType: TextInput.NativeRendering
            font.family: sansMedium.name
            font.weight: Font.Medium
            font.pixelSize: root.px(15)

            onAccepted: root.submit()
            onTextEdited: root.status = ""
            Keys.onEscapePressed: clear()
            Keys.onPressed: event => {
                if (event.key === Qt.Key_F2) {
                    root.nextSession()
                    event.accepted = true
                }
            }
        }
    }

    Text {
        x: Math.round((root.width - width) / 2)
        y: root.px(694)
        width: root.px(380)
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        visible: primaryScreen
        opacity: root.formIn * root.stay
        text: root.status !== "" ? root.status : keyboard.capsLock ? "Caps Lock is on" : ""
        color: "white"
        renderType: Text.NativeRendering
        font.family: sans.name
        font.weight: Font.Normal
        font.pixelSize: root.px(13)
    }

    // No mouse cursor anywhere
    MouseArea {
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.AllButtons
        cursorShape: Qt.BlankCursor
        onPressed: input.forceActiveFocus()
    }

    Component.onCompleted: input.forceActiveFocus()
}
