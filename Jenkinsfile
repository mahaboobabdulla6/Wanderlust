pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        skipDefaultCheckout(true)
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '10'))
    }

    environment {
        DOCKER_IMAGE = 'mahaboobabdulla/wonderlust'
        IMAGE_TAG = "hotel-prod-${BUILD_NUMBER}"
        ANSIBLE_DIR = '/opt/wanderlust-ansible'
        ANSIBLE_HOST_KEY_CHECKING = 'True'
    }

    stages {

        stage('GitHub Checkout') {
            steps {
                checkout scm
            }
        }

        stage('npm Security Audit') {
            steps {
                sh '''
                    docker run --rm \
                    -v "$WORKSPACE:/app" \
                    -w /app \
                    node:24-trixie-slim \
                    npm audit --omit=dev
                '''
            }
        }

        stage('Docker Build') {
            steps {
                sh '''
                    docker build --pull \
                    -t "$DOCKER_IMAGE:$IMAGE_TAG" .
                '''
            }
        }

        stage('Trivy Security Scan') {
            steps {
                sh '''
                    trivy image \
                    --scanners vuln \
                    --severity HIGH,CRITICAL \
                    --format table \
                    --output trivy-report.txt \
                    "$DOCKER_IMAGE:$IMAGE_TAG"
                '''

                archiveArtifacts artifacts: 'trivy-report.txt'

                sh '''
                    trivy image \
                    --scanners vuln \
                    --severity HIGH,CRITICAL \
                    --ignore-unfixed \
                    --exit-code 1 \
                    "$DOCKER_IMAGE:$IMAGE_TAG"
                '''
            }
        }

        stage('Release Verification') {
            steps {
                sh '''
                    docker run --rm \
                    --network none \
                    --entrypoint /nodejs/bin/node \
                    "$DOCKER_IMAGE:$IMAGE_TAG" \
                    -e 'console.log("Node:", process.version);
                    console.log("Mongoose:", require("mongoose").version);
                    console.log("UID:", process.getuid());
                    if (process.getuid() !== 65532) process.exit(1);'
                '''
            }
        }

        stage('Docker Hub Push') {
            steps {
                withCredentials([
                    usernamePassword(
                        credentialsId: 'dockerhub-credentials',
                        usernameVariable: 'DOCKER_USER',
                        passwordVariable: 'DOCKER_TOKEN'
                    )
                ]) {
                    sh '''
                        set +x

                        export DOCKER_CONFIG="$(mktemp -d)"

                        trap 'rm -rf "$DOCKER_CONFIG"' EXIT

                        printf '%s' "$DOCKER_TOKEN" | \
                        docker login \
                        -u "$DOCKER_USER" \
                        --password-stdin

                        docker push "$DOCKER_IMAGE:$IMAGE_TAG"

                        docker image inspect --format='{{range .RepoDigests}}{{println .}}{{end}}' "$DOCKER_IMAGE:$IMAGE_TAG" | grep "^$DOCKER_IMAGE@sha256:" | head -n 1 > image-digest.txt

                        test -s image-digest.txt

                        docker logout
                    '''
                }
            }
        }

        stage('Archive Release Digest') {
            steps {
                archiveArtifacts artifacts: 'image-digest.txt',
                    fingerprint: true
            }
        }

        stage('Ansible Pre-Deployment Check') {
            steps {
                sshagent(credentials: ['wanderlust-ssh']) {
                    sh '''
                        ansible application \
                        -i "$ANSIBLE_DIR/inventory-jenkins.ini" \
                        -m ping

                        ansible-playbook \
                        -i "$ANSIBLE_DIR/inventory-jenkins.ini" \
                        "$ANSIBLE_DIR/health-check.yml"

                        ansible-playbook \
                        -i "$ANSIBLE_DIR/inventory-jenkins.ini" \
                        "$ANSIBLE_DIR/deploy-cd.yml" \
                        --syntax-check
                    '''
                }
            }
        }

        stage('Deployment Approval') {
            steps {
                timeout(time: 30, unit: 'MINUTES') {
                    input message: """
                    Review the Trivy report and application tests.

                    Deploy ${readFile("image-digest.txt").trim()}
                    to the application server 10.0.0.137?

                    Remaining unfixed vulnerabilities
                    must be reviewed before approval.
                    """, ok: 'Approve Deployment'
                }
            }
        }

        stage('Ansible Deployment') {
            steps {
                sshagent(credentials: ['wanderlust-ssh']) {
                    sh '''
                        ansible-playbook \
                        -i "$ANSIBLE_DIR/inventory-jenkins.ini" \
                        "$ANSIBLE_DIR/deploy-cd.yml" \
                        -e "docker_image=$(cat image-digest.txt)"
                    '''
                }
            }
        }

        stage('Application Health Check') {
            steps {
                sshagent(credentials: ['wanderlust-ssh']) {
                    sh '''
                        ansible-playbook \
                        -i "$ANSIBLE_DIR/inventory-jenkins.ini" \
                        "$ANSIBLE_DIR/health-check.yml"
                    '''
                }
            }
        }
    }

    post {
        success {
            echo 'Wanderlust CI/CD pipeline completed successfully!'
            echo "Deployed image: ${readFile('image-digest.txt').trim()}"
        }

        failure {
            echo 'Pipeline failed. Check console output.'
            echo 'Check Ansible output for rollback status.'
        }

        aborted {
            echo 'Pipeline aborted or deployment approval expired.'
        }

        always {
            echo 'Pipeline execution completed.'
        }
    }
}
